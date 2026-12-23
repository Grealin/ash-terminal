import { SSHService } from '@/services'
import { updateTabAtom, type SessionTab } from '@/store'
import { useSetAtom } from 'jotai'
import { useEffect, type RefObject } from 'react'
import type { Terminal } from 'xterm'

// 生命周期只跟随标签实例，不跟随当前选择。清理和重新打开的 IPC 按发送顺序执行。
export function useTerminalConnection(
  { id, generation, config }: SessionTab,
  terminalRef: RefObject<Terminal | null>
): void {
  const update = useSetAtom(updateTabAtom)
  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) return
    let ended = false
    let started = false
    const cleanups: Array<() => void> = []
    const end = (reason?: string): void => {
      if (ended) return
      ended = true
      cleanups.forEach((cleanup) => cleanup())
      if (started) void SSHService.disconnectSSH(id).catch(console.error)
      if (reason) {
        terminal.writeln(`\r\n${reason}`)
        update(generation, 'disconnected')
      }
    }
    const connect = async (): Promise<void> => {
      // StrictMode 的首次试挂载会同步清理，不为它发起真实连接。
      await Promise.resolve()
      if (ended) return
      started = true
      terminal.writeln(`正在连接 ${config.name}…`)
      const result = await SSHService.connectSSH(config)
      if (ended) return
      if (!result.success) throw new Error(result.error || '连接失败')
      cleanups.push(
        SSHService.onShellData(id, (data) => terminal.write(data)),
        SSHService.onShellClose(id, () => end('连接已断开')),
        SSHService.onShellError(id, (error) => end(`Shell 错误：${error}`))
      )
      await SSHService.createInteractiveShell(id)
      if (ended) return
      const input = terminal.onData((data) => {
        void SSHService.writeToShell(id, data).catch((error) => end(String(error)))
      })
      cleanups.push(() => input.dispose())
      update(generation, 'connected')
    }
    void connect().catch((error) => end(`连接失败：${String(error)}`))
    return () => end()
  }, [config, generation, id, terminalRef, update])
}
