/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- 沙箱预加载脚本使用 Electron 提供的 CommonJS 接口 */
const { contextBridge } = require('electron')
const expose = (key, api) => contextBridge.exposeInMainWorld(key, api)
const dark = location.search === '?dark'
const listeners = {}
const listen = (k) => (id, fn) => {
  listeners[id + k] = fn
  return () => {
    delete listeners[id + k]
  }
}
const ok = async () => ({ success: true })
const providers = ['Kimi', '本地模型'].map((configName, i) => ({
  configName,
  id: String(i),
  model: i ? 'local-chat' : 'kimi-k2.5',
  baseUrl: 'https://example.org/v1',
  apiKey: '',
  temperature: 0.7,
  maxContextTokens: 200000,
  toolCallProtocol: 'Native JSON',
  streaming: true
}))
const tasks = [
  '查看根分区和日志目录的磁盘占用',
  '解释应用日志中的超时记录',
  '确认数据库备份目录大小',
  '查看系统负载与内存使用情况',
  '整理服务启动顺序',
  '比较两份配置文件的差异'
].map((name, i) => ({
  id: String(i),
  name,
  createdAt: new Date(2026, 5, 18 - i, 10 + i, 24 + i).getTime(),
  sessionId: 'demo',
  messageCount: 4 + i * 2
}))
const messages = []
const add = (role, content, other = {}) =>
  messages.push({
    role,
    content,
    index: messages.length,
    id: `m${messages.length}`,
    taskId: '0',
    createdAt: Date.now(),
    ...other
  })
add('user', '根分区还剩 28 GB，怎么查日志占用？')
add('assistant', '用 `du -sh /var/log` 可以查看日志目录的总大小，不会修改文件。')
expose('context', {
  getConfig: async () => ({
    theme: { defaultDarkMode: dark, accentColor: dark ? 'mint' : 'blue' },
    layout: { leftSideBarVisible: true, rightSideBarVisible: true },
    terminal: { fontSize: 14 }
  })
})
expose('electron', {
  isWindowMaximized: async () => false,
  onWindowMaximizeChanged: () => () => {}
})
expose('aiConfig', {
  getAiConfig: async () => ({
    activeProviderId: '0',
    providers,
    userSettings: {
      userExtraPrompt:
        '请用中文回答，先给结论，再解释依据。\n\n涉及文件修改时，先说明影响范围、备份方式和回滚步骤。\n\n遇到不确定的系统版本或路径时，先向我确认。',
      autoApproval: {
        enabled: false,
        allowedTools: ['list_directory'],
        commandFilter: {
          allowedCommandPrefixes: ['df -h'],
          deniedCommandPrefixes: ['reboot', 'shutdown']
        }
      }
    }
  }),
  getProviders: async () => providers,
  getActiveProvider: async () => providers[0],
  getAvailableToolsWithInfo: async () => [
    { name: 'list_directory', description: '浏览目录' },
    { name: 'read_file', description: '读取文件' }
  ]
})
const params = { command: 'du -sh /var/log' },
  name = 'execute_command'
expose('ai', {
  ...Object.fromEntries(
    [
      'Stream',
      'Thought',
      'Answer',
      'Error',
      'Done',
      'ToolCall',
      'ToolResult',
      'Retry',
      'Switched'
    ].map((k) => ['onTask' + k, listen(k)])
  ),
  getCurrentTask: async () => ({ task: { ...tasks[0], messages } }),
  getTaskList: async () => ({ tasks }),
  askTask: async (id, q) => {
    add('user', q)
    listeners[id + 'ToolCall']({ name, params })
    listeners[id + 'approval']({
      sessionId: id,
      requestId: 'demo',
      toolName: name,
      params,
      reason: '自动批准未启用，需要用户手动批准'
    })
  }
})
expose('toolApproval', {
  onToolApprovalRequest: listen('approval'),
  respondToolApproval: async () => {
    const result = { success: true, data: { stdout: '412M    /var/log', stderr: '', code: 0 } }
    add('assistant', null, {
      tool_calls: [
        { id: 'call1', type: 'function', function: { name, arguments: JSON.stringify(params) } }
      ]
    })
    add('tool', JSON.stringify(result), { tool_call_id: 'call1' })
    add(
      'assistant',
      '日志目录 `/var/log` 当前占用 **412 MB**。根分区还有 **28 GB** 可用空间，暂时不需要清理日志。\n\n如果要继续排查，可以查看各子目录的大小：\n\n```bash\ndu -h --max-depth=1 /var/log\n```'
    )
    listeners.demoToolResult({ name, result })
    listeners.demoAnswer({ content: messages.at(-1).content })
    listeners.demoDone()
    return { success: true }
  }
})
const prompt = '\x1b[1;32mops@debian\x1b[0m:\x1b[1;34m~\x1b[0m$ '
const lines = [
  'Debian GNU/Linux 12 (bookworm)  x86_64',
  '',
  prompt + 'uptime',
  ' 10:24:08 up 12 days,  3:42,  1 user,  load average: 0.28, 0.35, 0.32',
  '',
  prompt + 'df -h /',
  'Filesystem      Size  Used Avail Use% Mounted on',
  '/dev/vda1        48G   18G   28G  40% /',
  '',
  prompt + 'free -h',
  '               total    used    free   shared   buff/cache   available',
  'Mem:           8.0Gi   3.0Gi   1.8Gi    43Mi        3.2Gi       4.7Gi',
  'Swap:          2.0Gi      0B   2.0Gi',
  '',
  prompt + 'ls --color=auto',
  '\x1b[1;34mbackups  logs  projects  scripts\x1b[0m  README.md',
  '',
  prompt
]
expose('ssh', {
  getSessions: async () =>
    ['Debian · 应用服务', 'CentOS · 测试环境', 'Ubuntu · 数据分析'].map((name, i) => ({
      id: ['demo', 'test', 'lab'][i],
      name,
      host: ['app', 'test', 'data'][i] + '.example.org',
      port: 22,
      username: 'ops'
    })),
  connectSSH: ok,
  disconnectSSH: ok,
  resizeShell: ok,
  createInteractiveShell: ok,
  onShellData: (id, fn) => {
    setTimeout(() => fn(id === 'demo' ? lines.join('\r\n') : 'CentOS Linux\r\n'), 250)
    return () => {}
  },
  onShellClose: listen('Close'),
  onShellError: listen('ShellError'),
  executeSSHCommand: async () => ({ stdout: '/home/ops', stderr: '' }),
  getDirectoryFiles: async () =>
    ['backups', 'logs', 'projects', 'scripts', 'README.md'].map((name, i) => ({
      name,
      type: i === 4 ? 'file' : 'directory',
      size: 2048,
      modified: new Date()
    })),
  getSystemMonitorData: async () => ({
    systemInfo: {
      currentTime: '10:24:08',
      uptime: '12 days, 3:42',
      cpuUsage: 18.6,
      totalMemory: 8388608,
      usedMemory: 3145728
    },
    processStats: { total: 125, running: 2, stopped: 0, zombie: 0 },
    topProcesses: []
  })
})
