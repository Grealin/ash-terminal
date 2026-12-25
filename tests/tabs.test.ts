// yarn esbuild tests/tabs.test.ts --bundle --platform=node --packages=external --alias:@/services=./src/renderer/src/services --tsconfig=tsconfig.node.json --outfile=out/tabs.test.cjs
// node --test out/tabs.test.cjs
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createStore } from 'jotai'
import { Server } from 'ssh2'
import type { SSHConfig } from '../src/shared/models'
import { connectSSH, disconnectSSH, disconnectAllSSH, getSSH } from '../src/main/lib/SSHPool'
import { getPTYWorkingDirectory } from '../src/main/lib/WorkingDirectory'
import { getSubscriptionCount, trackSubscription } from '../src/main/lib/Subscriptions'
import { agentPool } from '../src/main/lib/ai/AgentManager'
import { taskStoreManager } from '../src/main/lib/ai/storage/TaskStore'
import { AiMode } from '../src/shared/models/AI'
import {
  activeTerminalSessionsAtom,
  closeTabAtom,
  currentSessionIdAtom,
  openTabAtom,
  selectedTabAtom,
  selectedTabIdAtom,
  sshConnectionStatusAtom,
  updateTabAtom
} from '../src/renderer/src/store/SessionStore'
import { currentThoughtAtom, selectedTaskIdAtom } from '../src/renderer/src/store/TaskStore'
import { uploadTargetDirAtom } from '../src/renderer/src/store/FileManagerAtom'
import { batchCommandTextAtom } from '../src/renderer/src/store/BatchCommandAtom'

const profile = (id: string, port = 22): SSHConfig => ({
  id,
  name: id,
  username: id,
  host: '127.0.0.1',
  port,
  authMethod: 'password'
})

test('逆序连接完成不抢焦点，切换保留各自的历史、输出、上传目录及命令草稿', () => {
  const root = createStore()
  root.set(openTabAtom, profile('a'))
  root.set(openTabAtom, profile('b'))
  const [a, b] = root.get(activeTerminalSessionsAtom)
  assert.equal(root.get(currentSessionIdAtom), null)
  root.set(updateTabAtom, b.generation, 'connected')
  root.set(updateTabAtom, a.generation, 'connected')
  assert.equal(root.get(currentSessionIdAtom), 'b')
  for (const tab of [a, b]) {
    assert.equal(tab.store.get(currentSessionIdAtom), tab.id)
    tab.store.set(selectedTaskIdAtom, `task-${tab.id}`)
    tab.store.set(uploadTargetDirAtom, `/${tab.id}`)
    tab.store.set(batchCommandTextAtom, `echo ${tab.id}`)
  }
  root.set(openTabAtom, profile('a'))
  assert.equal(root.get(activeTerminalSessionsAtom).length, 2)
  b.store.set(currentThoughtAtom, 'background')
  const current = root.get(selectedTabAtom)!.store
  assert.equal(current.get(currentThoughtAtom), '')
  assert.equal(current.get(selectedTaskIdAtom), 'task-a')
  assert.equal(current.get(uploadTargetDirAtom), '/a')
  assert.equal(current.get(batchCommandTextAtom), 'echo a')
  root.set(closeTabAtom, 'a')
  assert.equal(root.get(currentSessionIdAtom), 'b')
  assert.equal(root.get(selectedTabAtom)!.store.get(currentThoughtAtom), 'background')
  root.set(closeTabAtom, 'b')
  assert.equal(root.get(selectedTabIdAtom), null)
})

test('取消、重开、重连后忽略已失效的异步回调', () => {
  const root = createStore()
  root.set(openTabAtom, profile('a'))
  const first = root.get(selectedTabAtom)!
  root.set(closeTabAtom, 'a')
  root.set(openTabAtom, profile('a'))
  root.set(updateTabAtom, first.generation, 'connected')
  assert.equal(root.get(sshConnectionStatusAtom), 'connecting')
  const second = root.get(selectedTabAtom)!
  root.set(updateTabAtom, second.generation, 'connected')
  root.set(openTabAtom, profile('a'), true)
  root.set(updateTabAtom, second.generation, 'disconnected')
  assert.equal(root.get(sshConnectionStatusAtom), 'connecting')
  assert.notEqual(root.get(selectedTabAtom)!.store, second.store)
})

test('本机 SSH 双连接：首屏、回显、目录、断线和握手取消互不干扰', { timeout: 15000 }, async (t) => {
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
  const hostKey = key.export({ type: 'pkcs1', format: 'pem' })
  const server = new Server({ hostKeys: [hostKey] }, (client) => {
    let name = ''
    let shell = false
    client.on('error', () => undefined)
    client.on('authentication', (ctx) => {
      name = ctx.username
      ctx.accept()
    })
    client.on('session', (accept) => {
      const session = accept()
      session.on('pty', (accept) => accept?.())
      session.on('shell', (accept) => {
        shell = true
        const stream = accept()
        stream.write(`hello-${name}`)
        stream.on('data', (data: Buffer) => {
          if (data.toString() === 'exit') stream.end()
          else stream.write(`${name}:${data}`)
        })
      })
      session.on('exec', (accept, _reject, info) => {
        const stream = accept()
        const pid = name === 'a' ? 101 : 102
        if (info.command.includes('ps -u') && shell) stream.write('101\n102\n')
        if (info.command.includes('SSH_CONNECTION')) stream.write(`${pid}\n`)
        if (info.command.startsWith(`readlink /proc/${pid}/cwd`)) stream.write(`/home/${name}\n`)
        stream.exit(0)
        stream.end()
      })
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    disconnectAllSSH()
    server.close()
  })
  const { port } = server.address()
  const cancelled = connectSSH(profile('a', port))
  disconnectSSH('a')
  assert.equal((await cancelled).success, false)
  const results = await Promise.all(['a', 'b'].map((name) => connectSSH(profile(name, port))))
  assert.deepEqual(results, [{ success: true }, { success: true }])
  const a = getSSH('a')!
  const b = getSSH('b')!
  const greetings = Promise.all([once(a, 'data'), once(b, 'data')])
  await Promise.all([a.createShell(), b.createShell()])
  assert.deepEqual(await greetings, [['hello-a'], ['hello-b']])
  assert.deepEqual(await Promise.all(['a', 'b'].map(getPTYWorkingDirectory)), [
    '/home/a',
    '/home/b'
  ])
  const closed = once(a, 'close')
  a.writeToShell('exit')
  await closed
  assert.equal(getSSH('a'), undefined)
  const echo = once(b, 'data')
  b.writeToShell('still here')
  assert.deepEqual(await echo, ['b:still here'])
})

test(
  '反复关闭全部会话：服务端收到断开，挂起命令、握手、订阅和 Agent 全部释放',
  { timeout: 15000 },
  async (t) => {
    const hostKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      type: 'pkcs1',
      format: 'pem'
    })
    const clients = new Set<NodeJS.EventEmitter>()
    const server = new Server({ hostKeys: [hostKey] }, (client) => {
      clients.add(client)
      client.on('error', () => undefined)
      client.once('close', () => clients.delete(client))
      client.on('authentication', (ctx) => {
        if (ctx.username === 'pending') server.emit('handshake-pending')
        else ctx.accept()
      })
      client.on('session', (accept) => {
        const session = accept()
        session.on('exec', (accept) => {
          const stream = accept()
          stream.on('error', () => undefined)
          stream.write('partial')
          server.emit('command-pending')
        })
      })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
      disconnectAllSSH()
      server.close()
    })
    const { port } = server.address()
    for (let i = 0; i < 5; i++) {
      const ids = ['first', 'second', 'third']
      const connected = await Promise.all(ids.map((id) => connectSSH(profile(id, port))))
      assert.ok(connected.every((result) => result.success))
      const pending = once(server, 'handshake-pending')
      const connecting = connectSSH(profile('pending', port))
      await pending
      const commandStarted = once(server, 'command-pending')
      const command = assert.rejects(getSSH('first')!.execCommand('fixture'), /SSH 连接已关闭/)
      await commandStarted
      let removed = 0
      for (const id of ids) {
        await agentPool.createAgent({ sessionId: id, mode: AiMode.AGENT, operatingSystem: 'test' })
        trackSubscription('onShellData', id, {} as Electron.WebContents, () => {
          removed++
        })
      }
      const orphan = taskStoreManager.getStore('orphan')
      trackSubscription('onTaskStream', 'orphan', {} as Electron.WebContents, () => {
        removed++
      })
      assert.equal(clients.size, 4)
      const closed = [...clients].map(
        (client) => new Promise<void>((resolve) => client.once('close', resolve))
      )
      // 模拟一个 Shell 关闭异常，仍需销毁其底层连接并继续关闭其他会话。
      const log = t.mock.method(console, 'error', () => undefined)
      if (i === 0) {
        t.mock.method(getSSH('second')!, 'closeShell', () => {
          throw new Error('fixture shell close failure')
        })
      }
      disconnectAllSSH()
      assert.equal(log.mock.callCount(), i === 0 ? 1 : 0)
      if (i === 0)
        assert.match(String(log.mock.calls[0].arguments[1]), /fixture shell close failure/)
      log.mock.restore()
      for (const id of ids) assert.equal(getSSH(id), undefined)
      disconnectAllSSH()
      await Promise.all([command, agentPool.waitForClosing(), ...closed])
      assert.equal((await connecting).success, false)
      assert.equal(clients.size, 0)
      assert.equal(getSubscriptionCount(), 0)
      assert.equal(removed, 4)
      for (const id of ids) {
        assert.equal(getSSH(id), undefined)
        assert.equal(agentPool.getAgent(id), undefined)
      }
      assert.notEqual(taskStoreManager.getStore('orphan'), orphan)
    }
  }
)
