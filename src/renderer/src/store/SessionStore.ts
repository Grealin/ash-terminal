import type { SSHConfig } from '@shared/models'
import { SSHService } from '@/services/SSHService'
import { atom, createStore } from 'jotai'

export type SSHConnectionStatus = 'disconnected' | 'connecting' | 'connected'
export interface SessionTab {
  id: string
  name: string
  config: SSHConfig
  status: SSHConnectionStatus
  generation: number
  store: ReturnType<typeof createStore>
}

export const sessionsAtom = atom<SSHConfig[]>([])
export const sessionLoadAtom = atom<'idle' | 'loading' | 'ready' | 'error'>('idle')
export const loadSessionsAtom = atom(null, async (get, set) => {
  if (get(sessionLoadAtom) === 'loading') return
  set(sessionLoadAtom, 'loading')
  try {
    // 如果读取期间编辑器已保存，重新获取，避免旧快照覆盖新配置。
    let before: SSHConfig[]
    let saved: SSHConfig[]
    do {
      before = get(sessionsAtom)
      saved = await SSHService.getSessions()
    } while (before !== get(sessionsAtom))
    set(sessionsAtom, saved)
    set(sessionLoadAtom, 'ready')
  } catch {
    set(sessionLoadAtom, 'error')
  }
})
export const activeTerminalSessionsAtom = atom<SessionTab[]>([])
export const selectedTabIdAtom = atom<string | null>(null)
export const selectedTabAtom = atom((get) =>
  get(activeTerminalSessionsAtom).find((tab) => tab.id === get(selectedTabIdAtom))
)

// 只有已就绪的 shell 才能作为命令、文件和 AI 操作的目标。
const boundSessionAtom = atom<string | null>(null)
export const currentSessionIdAtom = atom((get) => {
  const tab = get(selectedTabAtom)
  return get(boundSessionAtom) ?? (tab?.status === 'connected' ? tab.id : null)
})
export const sshConnectionStatusAtom = atom<SSHConnectionStatus>((get) =>
  get(boundSessionAtom) ? 'connected' : (get(selectedTabAtom)?.status ?? 'disconnected')
)

let generation = 0
export const openTabAtom = atom(null, (get, set, config: SSHConfig, reconnect = false) => {
  const tabs = get(activeTerminalSessionsAtom)
  const existing = tabs.find((tab) => tab.id === config.id)
  set(selectedTabIdAtom, config.id)
  if (
    existing &&
    (existing.status === 'connecting' || (!reconnect && existing.status === 'connected'))
  )
    return
  const store = createStore()
  store.set(boundSessionAtom, config.id)
  const tab: SessionTab = {
    id: config.id,
    name: config.name,
    config,
    status: 'connecting',
    generation: ++generation,
    store
  }
  set(
    activeTerminalSessionsAtom,
    existing ? tabs.map((item) => (item === existing ? tab : item)) : [...tabs, tab]
  )
})

export const updateTabAtom = atom(null, (get, set, key: number, status: SSHConnectionStatus) => {
  const tabs = get(activeTerminalSessionsAtom)
  const tab = tabs.find((item) => item.generation === key)
  if (!tab || tab.status === 'disconnected') return
  set(
    activeTerminalSessionsAtom,
    tabs.map((item) => (item === tab ? { ...item, status } : item))
  )
})

export const closeTabAtom = atom(null, (get, set, id: string) => {
  const tabs = get(activeTerminalSessionsAtom)
  const index = tabs.findIndex((tab) => tab.id === id)
  if (index < 0) return
  const remaining = tabs.filter((tab) => tab.id !== id)
  set(activeTerminalSessionsAtom, remaining)
  if (get(selectedTabIdAtom) === id) {
    set(selectedTabIdAtom, (remaining[index] ?? remaining[index - 1])?.id ?? null)
  }
})
