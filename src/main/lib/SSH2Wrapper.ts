import { SSHConfig } from '@shared/models'
import { EventEmitter } from 'events'
import * as fs from 'fs'
import {
  Channel,
  Client,
  ConnectConfig,
  type AlgorithmList,
  type KexAlgorithm,
  type ServerHostKeyAlgorithm
} from 'ssh2'

/**
 * SSH2 连接包装器，提供与 NodeSSH 类似的 API
 */
export class SSH2Wrapper extends EventEmitter {
  private client: Client
  private connected: boolean = false
  private shell: Channel | null = null
  private cancelConnect?: () => void
  private readonly pendingCommands = new Set<() => void>()
  private disposed = false
  private shellPid: number | null = null

  constructor() {
    super()
    this.client = new Client()
  }

  /**
   * 获取 PTY Shell 进程的 PID
   * 用于通过 /proc/PID/cwd 追踪终端的工作目录
   */
  getShellPid(): number | null {
    return this.shellPid
  }

  /**
   * 连接到SSH服务器
   */
  async connect(config: SSHConfig): Promise<void> {
    if (this.disposed || this.connected || this.cancelConnect) throw new Error('连接已使用')

    return new Promise((resolve, reject) => {
      const connectConfig: ConnectConfig = {
        host: config.host,
        port: config.port,
        username: config.username,
        readyTimeout: 180000, // 3分钟 = 180秒
        keepaliveInterval: 30000,
        keepaliveCountMax: 3, // 允许3次心跳失败
        algorithms: {
          // 使用 append 模式：继承 ssh2 默认的现代算法
          // 同时追加老旧算法作为降级兼容
          // 注意：需 as 断言，因 @types/ssh2 的 Record 类型要求所有键存在，
          // 但 ssh2 运行时仅按实际键处理
          kex: {
            append: [
              'diffie-hellman-group-exchange-sha1',
              'diffie-hellman-group14-sha1',
              'diffie-hellman-group1-sha1'
            ]
          } as AlgorithmList<KexAlgorithm>,
          // 追加 DSA 主机密钥支持，兼容老旧嵌入式系统
          serverHostKey: {
            append: ['ssh-dss']
          } as AlgorithmList<ServerHostKeyAlgorithm>
        }
      }

      // 处理认证方式
      if (config.authMethod === 'password' && config.password) {
        connectConfig.password = config.password
      }

      if (config.authMethod === 'key' && config.privateKey) {
        try {
          let keyContent: string | Buffer
          if (config.privateKeySource === 'path') {
            // 显式文件路径：以 Buffer 读取，与原始行为一致
            keyContent = fs.readFileSync(config.privateKey)
          } else if (config.privateKeySource === 'content') {
            // 显式密钥内容：规范化换行符并清理首尾空白
            keyContent = config.privateKey.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
            // 确保 PEM 格式以换行结尾
            if (!keyContent.endsWith('\n')) {
              keyContent += '\n'
            }
          } else {
            // privateKeySource 缺失（旧数据兜底）：保留 fs.existsSync 试探
            if (fs.existsSync(config.privateKey)) {
              keyContent = fs.readFileSync(config.privateKey)
            } else {
              keyContent = config.privateKey.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
              if (!keyContent.endsWith('\n')) {
                keyContent += '\n'
              }
            }
          }

          connectConfig.privateKey = keyContent

          if (config.passphrase) {
            connectConfig.passphrase = config.passphrase
          }
        } catch (error) {
          reject(new Error(`Failed to read private key: ${error}`))
          return
        }
      }

      const timeout = setTimeout(() => fail(new Error('SSH 连接超时')), 180000)
      const fail = (error: Error): void => {
        clearTimeout(timeout)
        this.cancelConnect = undefined
        const wasConnected = this.connected
        this.connected = false
        reject(error)
        if (wasConnected) this.emit('close')
      }
      this.cancelConnect = () => fail(new Error('连接已取消'))
      this.client.once('ready', () => {
        if (this.disposed || !this.cancelConnect) {
          this.client.end()
          return
        }
        clearTimeout(timeout)
        this.cancelConnect = undefined
        this.connected = true
        resolve()
      })
      this.client.on('error', fail)
      this.client.once('close', () => fail(new Error('SSH 连接已关闭')))
      this.client.connect(connectConfig)
    })
  }

  /**
   * 执行SSH命令
   */
  async execCommand(command: string): Promise<{ stdout: string; stderr: string; code: number }> {
    if (!this.connected) {
      throw new Error('SSH connection not established')
    }

    return new Promise((resolve, reject) => {
      let channel: Channel | undefined
      let stdout = ''
      let stderr = ''
      const onData = (data: Buffer): void => {
        stdout += data.toString()
      }
      const onStderr = (data: Buffer): void => {
        stderr += data.toString()
      }
      const finish = (error?: unknown, code = 0): void => {
        if (!this.pendingCommands.delete(cancel)) return
        clearTimeout(timeout)
        channel?.off('data', onData)
        channel?.stderr.off('data', onStderr)
        if (error) reject(error)
        else resolve({ stdout, stderr, code: code ?? 0 })
        stdout = stderr = ''
      }
      const cancel = (): void => finish(new Error('SSH 连接已关闭'))
      const timeout = setTimeout(() => {
        finish(new Error('Command execution timeout'))
        channel?.destroy()
      }, 180000)
      this.pendingCommands.add(cancel)
      try {
        this.client.exec(command, (err, stream) => {
          if (err) return finish(err)
          if (!this.pendingCommands.has(cancel)) {
            stream.destroy()
            return
          }
          channel = stream
          stream.once('close', (code: number) => finish(undefined, code))
          stream.on('error', finish)
          stream.stderr.on('error', finish)
          stream.on('data', onData)
          stream.stderr.on('data', onStderr)
        })
      } catch (error) {
        finish(error)
      }
    })
  }

  /**
   * 检查连接状态
   */
  isConnected(): boolean {
    return this.connected
  }

  /**
   * 关闭连接，彻底清理所有监听器
   */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancelConnect?.()
    this.connected = false
    for (const cancel of this.pendingCommands) cancel()
    try {
      this.closeShell()
    } finally {
      this.removeAllListeners()
      // 保留 client 的 error 处理器，接收断开过程中迟到的错误。
      this.client.destroy()
    }
  }

  /**
   * 获取SFTP连接
   */
  async getSftp(): Promise<any> {
    if (!this.connected) {
      throw new Error('SSH connection not established')
    }

    return new Promise((resolve, reject) => {
      this.client.sftp((err, sftp) => {
        if (err) {
          reject(err)
        } else {
          resolve(sftp)
        }
      })
    })
  }

  /**
   * 创建交互式Shell
   */
  async createShell(): Promise<void> {
    if (!this.connected) {
      throw new Error('SSH connection not established')
    }

    if (this.shell) throw new Error('Shell already created')
    // 在创建 PTY shell 之前，记录当前用户的 shell 进程快照
    const beforePids = await this.getShellProcessPids()
    if (!this.connected) throw new Error('连接已断开')

    return new Promise((resolve, reject) => {
      this.client.shell(
        {
          term: 'xterm-256color',
          cols: 80,
          rows: 24,
          width: 640,
          height: 480
        },
        async (err, stream) => {
          if (err) {
            reject(err)
            return
          }

          if (!this.connected || this.shell) {
            stream.end()
            reject(new Error('Shell 已失效'))
            return
          }
          this.shell = stream

          // 转发shell数据
          stream.setEncoding('utf8')
          stream.on('data', (data: string) => {
            this.emit('data', data)
          })

          stream.on('close', () => {
            this.shell = null
            this.shellPid = null
            this.emit('close')
          })

          stream.on('error', (error: Error) => {
            if (this.shell === stream) {
              if (this.listenerCount('error')) this.emit('error', error)
              this.emit('close')
            }
          })

          try {
            // 通过 execCommand 对比前后进程快照，静默获取 PTY Shell PID
            await this.captureShellPidViaExec(beforePids)
          } catch (e) {
            console.warn('[SSH2Wrapper] 捕获 Shell PID 失败:', e)
          }

          resolve()
        }
      )
    })
  }

  /**
   * 向Shell写入数据
   */
  writeToShell(data: string): boolean {
    if (!this.shell) {
      throw new Error('Shell not created')
    }
    return this.shell.write(data)
  }

  /**
   * 调整终端尺寸
   */
  resizeShell(cols: number, rows: number): void {
    if (this.shell && this.shell.setWindow) {
      this.shell.setWindow(rows, cols, 0, 0)
    }
  }

  /**
   * 获取当前用户的所有 shell 进程 PID 集合
   * 通过 execCommand 在后端静默执行，不在终端显示任何内容
   */
  private async getShellProcessPids(): Promise<Set<number>> {
    try {
      // 只比较有控制终端的 shell，排除快照命令自身。
      const result = await this.execCommand(
        `LC_ALL=C ps -u "$(whoami)" -o pid,tty,comm --no-headers | awk '$2 !~ /^[?]/ && $3 ~ /^-?(bash|sh|zsh|fish|ash|dash)$/ {print $1}'`
      )
      if (result.code !== 0) return new Set()

      return new Set(result.stdout.trim().split('\n').filter(Boolean).map(Number))
    } catch {
      return new Set()
    }
  }

  /**
   * 通过 execCommand 静默捕获 PTY Shell 进程 PID
   * 对比 shell 创建前后的进程快照，新增的 shell 进程即为 PTY shell。
   * 完全在后端执行，终端用户不可见。
   */
  private async captureShellPidViaExec(beforePids: Set<number>): Promise<void> {
    // 短暂等待确保 PTY shell 进程完全启动
    await new Promise((r) => setTimeout(r, 300))

    // 获取创建后的 shell 进程快照
    const afterPids = await this.getShellProcessPids()

    if (!this.shell) return
    const candidates = [...afterPids].filter(
      (pid) => Number.isSafeInteger(pid) && pid > 0 && !beforePids.has(pid)
    )
    // Linux 同账号并行登录时按 SSH 传输连接核对；不猜测最大 PID。
    if (!candidates.length) return
    const match = await this.execCommand(
      `if [ -n "$SSH_CONNECTION" ] && [ -d /proc/self ]; then for pid in ${candidates.join(' ')}; do grep -Fzxq "SSH_CONNECTION=$SSH_CONNECTION" /proc/$pid/environ 2>/dev/null && echo "$pid"; done; exit 0; else exit 1; fi`
    )
    if (!this.shell) return
    const pid =
      match.code === 0
        ? Number(match.stdout.trim())
        : candidates.length === 1
          ? candidates[0]
          : null
    this.shellPid = pid && candidates.includes(pid) ? pid : null
  }

  /**
   * 关闭Shell，清理 stream 监听器
   */
  closeShell(): void {
    if (this.shell) {
      const shell = this.shell
      this.shell = null
      this.shellPid = null
      shell.removeAllListeners()
      shell.on('error', () => {})
      shell.end()
    }
  }

  /**
   * 测试连接状态 - 执行简单的echo命令
   */
  async testConnection(): Promise<boolean> {
    try {
      const result = await this.execCommand('echo "connection-test"')
      return result.stdout.trim() === 'connection-test'
    } catch (error) {
      console.warn('SSH连接测试失败:', error)
      return false
    }
  }
}
