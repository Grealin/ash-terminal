import type { SSHConfig } from '@shared/models'
import { SSH2Wrapper } from './SSH2Wrapper'
import { cleanupAllSubscriptions, cleanupSubscriptions } from './Subscriptions'
import { taskManager } from './ai/TaskManager'

// 握手前即登记，允许关闭正在连接的标签；业务操作只能获取就绪的连接。
const connections = new Map<string, SSH2Wrapper>()

export function getSSH(id: string): SSH2Wrapper | undefined {
  const ssh = connections.get(id)
  return ssh?.isConnected() ? ssh : undefined
}

export function disconnectSSH(id: string): void {
  const ssh = connections.get(id)
  connections.delete(id)
  cleanupSubscriptions(id)
  try {
    taskManager.closeSession(id)
  } finally {
    ssh?.dispose()
  }
}

export function disconnectAllSSH(): void {
  // 先移除订阅，防止关闭期间继续向已销毁的 WebContents 发送事件。
  cleanupAllSubscriptions()
  for (const id of [...connections.keys()]) {
    try {
      disconnectSSH(id)
    } catch (error) {
      console.error(`[SSHPool] 关闭 SSH 会话 ${id} 失败:`, error)
    }
  }
  // 包括只浏览过历史、已不在 SSH 连接池中的会话。
  taskManager.closeAllSessions()
}

export async function connectSSH(config: SSHConfig): Promise<{ success: boolean; error?: string }> {
  const { id } = config
  if (connections.has(id)) disconnectSSH(id)
  const ssh = new SSH2Wrapper()
  connections.set(id, ssh)
  // 先让同一次 close 的 IPC 监听器收到通知，再清理。旧实例不可关闭新连接。
  ssh.once('close', () =>
    queueMicrotask(() => {
      if (connections.get(id) === ssh) disconnectSSH(id)
    })
  )
  try {
    await ssh.connect(config)
    if (getSSH(id) !== ssh) throw new Error('连接已取消')
    return { success: true }
  } catch (error) {
    if (connections.get(id) === ssh) disconnectSSH(id)
    return { success: false, error: error instanceof Error ? error.message : String(error) }
  }
}
