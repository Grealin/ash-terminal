// yarn build 后执行 node --test tests/ssh-shutdown.test.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const require = createRequire(import.meta.url)

if (process.versions.electron) {
  // 只测试隔离实例。直接运行本文件不能触碰用户的真实配置。
  const { app } = require('electron')
  const port = Number(process.env.ASH_FIXTURE_PORT)
  assert.ok(port && process.env.ASH_FIXTURE_DIR)
  app.setPath('userData', process.env.ASH_FIXTURE_DIR)
  app.once('browser-window-created', (_, win) => {
    win.show = () => {}
    win.webContents.once('did-finish-load', async () => {
      try {
        const connected = await win.webContents
          .executeJavaScript(`Promise.all(['a','b','c'].map(async id => {
          const result = await window.ssh.connectSSH({id,name:id,host:'127.0.0.1',port:${port},username:id,authMethod:'password'})
          if(!result.success) return false
          window.ssh.onShellData(id,()=>{})
          await window.ssh.createInteractiveShell(id)
          await window.ai.getCurrentTask(id)
          return true
        }))`)
        assert.deepEqual(connected, [true, true, true])
        if (process.env.ASH_FIXTURE_MODE === 'window') win.close()
        else {
          app.quit()
          if (process.env.ASH_FIXTURE_MODE === 'repeat') app.quit()
        }
      } catch (error) {
        console.error(error)
        app.exit(1)
      }
    })
  })
  require('../out/main/index.js')
} else {
  for (const mode of ['window', 'quit', 'repeat']) {
    test(
      `Electron ${mode}: 三个真实 SSH Shell 全部断开，应用自行退出`,
      { timeout: 20000 },
      async (t) => {
        if (mode === 'window' && process.platform === 'darwin')
          return t.skip('macOS 关闭窗口后应用继续驻留')
        const { Server } = require('ssh2')
        const dir = await mkdtemp(join(tmpdir(), 'ash-shutdown-'))
        const hostKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
          type: 'pkcs1',
          format: 'pem'
        })
        let shells = 0
        let closed = 0
        const disconnected = Promise.withResolvers()
        const server = new Server({ hostKeys: [hostKey] }, (client) => {
          client.on('error', () => {})
          client.on('authentication', (ctx) => ctx.accept())
          client.once('close', () => {
            if (++closed === 3) disconnected.resolve()
          })
          client.on('session', (accept) => {
            const channel = accept()
            channel.on('pty', (accept) => accept())
            channel.on('shell', (accept) => {
              shells++
              accept().on('error', () => {})
            })
            channel.on('exec', (accept) => {
              const stream = accept()
              stream.exit(0)
              stream.end()
            })
          })
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        const env = {
          ...process.env,
          ASH_FIXTURE_PORT: String(server.address().port),
          ASH_FIXTURE_DIR: dir,
          ASH_FIXTURE_MODE: mode
        }
        delete env.ELECTRON_RUN_AS_NODE
        delete env.ELECTRON_RENDERER_URL
        const proc = spawn(require('electron'), [fileURLToPath(import.meta.url)], {
          env,
          stdio: ['ignore', 'ignore', 'pipe'],
          timeout: 15000
        })
        let errors = ''
        proc.stderr.on('data', (data) => {
          errors += data
        })
        t.after(async () => {
          if (proc.exitCode === null) proc.kill()
          server.close()
          await rm(dir, { recursive: true, force: true, maxRetries: 5 })
        })
        const [code] = await once(proc, 'close')
        assert.equal(code, 0, `shells=${shells}, closed=${closed}, ${errors.slice(-800)}`)
        assert.equal(shells, 3)
        await disconnected.promise
        assert.equal(closed, 3)
        assert.doesNotMatch(
          errors,
          /Database not initialized|MaxListenersExceededWarning|Uncaught Exception|等待 AI 任务结束超时/
        )
      }
    )
  }
}
