// node --test tests/approval-lifecycle.test.mjs
/* eslint-disable @typescript-eslint/explicit-function-return-type -- 直接由 Node 运行的 JavaScript 测试 */
// 保留真实 Agent、ToolManager 和事件流，只替换外部依赖。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { build } from 'esbuild'

const mocks = {
  '@/lib/AiConfigStore': `export const getActiveProvider=()=>({apiKey:'fixture',model:'fixture',streaming:false,toolCallProtocol:globalThis.fixture.protocol}); export const getAiConfig=()=>({userSettings:{autoApproval:{enabled:globalThis.fixture.autoApprove??false,allowedTools:['sample']}}})`,
  '@/lib/WorkingDirectory': `export const getPTYWorkingDirectory=async()=>'.'`,
  '../storage/TaskStore': `export const taskStoreManager={getStore:()=>({hasActiveTask:()=>true,getMessages:()=>[{role:'user',content:'start'}],addMessage:m=>globalThis.fixture.messages.push(m)})}`,
  openai: `export default class {chat={completions:{create:async()=>({choices:[{message:globalThis.fixture.responses.shift()}]})}}}`,
  './index': `class Tool {getDefinition(){return {name:'sample'}} toOpenAITool(){return {}} async execute(){globalThis.fixture.executions++;globalThis.fixture.started?.();await globalThis.fixture.gate;return {success:true}}}
  export {Tool as CommandTool,Tool as DirectoryTool,Tool as FileCreateTool,Tool as FileModifyTool,Tool as FileReadTool,Tool as FileSearchTool,Tool as SudoCommandTool}`
}
const bundle = await build({
  stdin: {
    contents: `export {Agent} from './src/main/lib/ai/core/Agent';export {toolManager} from './src/main/lib/ai/tools/ToolManager'`,
    resolveDir: process.cwd()
  },
  tsconfig: 'tsconfig.node.json',
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
  plugins: [
    {
      name: 'fixtures',
      setup(b) {
        b.onResolve({ filter: /.*/ }, (args) =>
          Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'mock' } : undefined
        )
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => ({ contents: mocks[args.path] }))
      }
    }
  ]
})
const { Agent, toolManager } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
)

test('同毫秒同名请求独立结算，停止不影响其他会话', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  const { agent, fixture } = setup('Native JSON')
  const requests = []
  const collect = (request) => requests.push(request)
  toolManager.on('approval-request', collect)
  t.after(() => toolManager.off('approval-request', collect))
  const running = ['a', 'a', 'b'].map((sessionId) =>
    toolManager.executeTool('sample', { sessionId }, {})
  )
  await new Promise((resolve) => setImmediate(resolve))
  agent.stop()
  toolManager.handleApprovalResponse({ requestId: requests[2].requestId, approved: true })
  assert.equal(new Set(requests.map((r) => r.requestId)).size, 3)
  const [first, second, other] = await Promise.all(running)
  assert.match(first.error, /停止.*拒绝/)
  assert.match(second.error, /停止.*拒绝/)
  assert.equal(other.success, true)
  assert.equal(fixture.executions, 1)
})

test('一轮多个调用：停止后每个原生调用都有对应的失败记录', async () => {
  const { agent, fixture } = setup('Native JSON', 3)
  const pending = once(toolManager, 'approval-request')
  const answer = agent.ask('test')
  await pending
  agent.stop()
  await answer
  const replies = fixture.messages.filter((m) => m.role === 'tool')
  assert.deepEqual(
    replies.map((m) => m.tool_call_id),
    ['tool-0', 'tool-1', 'tool-2']
  )
  assert.ok(replies.every((m) => JSON.parse(m.content).success === false))
  assert.equal(fixture.executions, 0)
})

function setup(protocol, count = 1) {
  const calls = Array.from({ length: count }, (_, i) => ({
    id: `tool-${i}`,
    type: 'function',
    function: { name: 'sample', arguments: '{}' }
  }))
  const message =
    protocol === 'XML'
      ? {
          role: 'assistant',
          content: '<action><name>sample</name><params>{}</params></action>'.repeat(count)
        }
      : { role: 'assistant', content: null, tool_calls: calls }
  const fixture = (globalThis.fixture = {
    protocol,
    messages: [],
    executions: 0,
    responses: [message, { role: 'assistant', content: 'done' }]
  })
  const agent = new Agent({ sessionId: 'a', mode: 'agent', operatingSystem: 'test' })
  const events = []
  agent.on('tool-result', ({ result }) => events.push(result.error))
  agent.on('done', () => events.push('done'))
  return { agent, events, fixture }
}
for (const protocol of ['Native JSON', 'XML']) {
  test(`${protocol}: 停止先返回拒绝结果，再结束回答`, async () => {
    const { agent, events, fixture } = setup(protocol)
    const errors = []
    agent.on('error', (error) => errors.push(error))
    const pending = once(toolManager, 'approval-request')
    const answer = agent.ask('test')
    const [request] = await pending
    const stopped = agent.stop()
    toolManager.handleApprovalResponse({ requestId: request.requestId, approved: true })
    await stopped
    assert.equal(events.at(-1), 'done')
    await answer
    assert.equal(fixture.executions, 0)
    assert.equal(events.length, 2, JSON.stringify(events))
    assert.match(events[0], /停止.*拒绝/)
    assert.equal(events[1], 'done')
    assert.deepEqual(errors, [])
    assert.match(fixture.messages.at(-1).content, /停止.*拒绝/)
  })
  test(`${protocol}: 60 秒到期自动拒绝，结果不归因于用户`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { agent, events, fixture } = setup(protocol)
    const pending = once(toolManager, 'approval-request')
    const answer = agent.ask('test')
    await pending
    t.mock.timers.tick(59999)
    assert.deepEqual(events, [])
    t.mock.timers.tick(1)
    await answer
    assert.equal(fixture.executions, 0)
    assert.match(events[0], /超时.*自动拒绝/)
    assert.match(fixture.messages.at(-2).content, /超时.*自动拒绝/)
    assert.doesNotMatch(events[0], /用户拒绝/)
  })
}

test('到期但计时器尚未调度时也不接受批准', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 })
  const { fixture } = setup('Native JSON')
  const request = once(toolManager, 'approval-request')
  const result = toolManager.executeTool('sample', { sessionId: 'a' }, {})
  const [{ requestId }] = await request
  t.mock.timers.setTime(61000)
  toolManager.handleApprovalResponse({ requestId, approved: true })
  assert.match((await result).error, /超时.*自动拒绝/)
  assert.equal(fixture.executions, 0)
})

test('手动拒绝保留原始原因，不误报超时', async () => {
  const { fixture } = setup('Native JSON')
  const request = once(toolManager, 'approval-request')
  const result = toolManager.executeTool('sample', { sessionId: 'a' }, {})
  const [{ requestId }] = await request
  toolManager.handleApprovalResponse({ requestId, approved: false, reason: '用户拒绝执行' })
  assert.equal((await result).error, '用户拒绝执行')
  assert.equal(fixture.executions, 0)
})

test('停止等待正在执行的工具完成后才结束资源清理', async () => {
  let markStarted
  let finishTool
  const started = new Promise((resolve) => {
    markStarted = resolve
  })
  const gate = new Promise((resolve) => {
    finishTool = resolve
  })
  const { agent, fixture } = setup('Native JSON')
  fixture.autoApprove = true
  fixture.started = markStarted
  fixture.gate = gate
  const answer = agent.ask('test')
  await started
  const stopping = agent.stop()
  assert.ok(stopping instanceof Promise)
  assert.equal(agent.stop(), stopping)
  let settled = false
  void stopping.then(() => {
    settled = true
  })
  await Promise.resolve()
  assert.equal(settled, false)
  finishTool()
  await stopping
  await answer
  assert.equal(fixture.executions, 1)
})
