import { Icon } from '@/components/Icon'
import {
  activeTerminalSessionsAtom,
  loadSessionsAtom,
  openTabAtom,
  selectedTabIdAtom,
  sessionLoadAtom,
  sessionsAtom
} from '@/store'
import type { SSHConfig } from '@shared/models'
import { useAtomValue, useSetAtom } from 'jotai'
import { useEffect, useRef, useState } from 'react'

type Management = {
  onEdit: (session: SSHConfig) => void
  onDelete: (session: SSHConfig) => void
}

const address = ({ username, host, port }: SSHConfig): string => `${username}@${host}:${port}`
const labels = { connecting: '连接中', connected: '已连接', disconnected: '已断开' }

export function SessionDirectory({
  management,
  onDismiss
}: {
  management?: Management
  onDismiss?: () => void
}): React.JSX.Element {
  const sessions = useAtomValue(sessionsAtom)
  const state = useAtomValue(sessionLoadAtom)
  const reload = useSetAtom(loadSessionsAtom)
  const open = useSetAtom(openTabAtom)
  const selected = useAtomValue(selectedTabIdAtom)
  const tabs = useAtomValue(activeTerminalSessionsAtom)
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const isPicker = !management
  useEffect(() => {
    if (isPicker && state === 'ready') input.current?.focus({ preventScroll: true })
  }, [isPicker, state])
  const term = query.trim().toLowerCase()
  const results = sessions.filter((s) => `${s.name} ${address(s)}`.toLowerCase().includes(term))
  const clear = (): void => {
    setQuery('')
    input.current?.focus()
  }

  if (state === 'error')
    return (
      <div role="alert" className="flex flex-wrap items-center justify-center gap-2 py-2 text-sm">
        <Icon name="alert-circle" size="sm" className="text-[var(--color-error)]" />
        无法加载会话
        <button
          className="cursor-pointer rounded-md bg-[var(--color-bg-tertiary)] px-3 py-1"
          onClick={() => void reload()}
        >
          重新加载
        </button>
      </div>
    )
  if (state !== 'ready')
    return (
      <p role="status" className="text-sm">
        正在加载会话…
      </p>
    )
  if (!sessions.length)
    return (
      <div className="my-auto flex flex-col items-center gap-3 text-center text-sm text-[var(--color-text-secondary)]">
        <Icon name="server" size="lg" strokeWidth={1.5} />
        尚未保存会话
      </div>
    )

  return (
    <div
      className={`flex min-h-0 flex-col gap-2 ${management ? 'flex-1' : 'max-h-[45vh]'}`}
      style={isPicker ? { height: `${3 + Math.min(sessions.length, 5) * 4.5}rem` } : undefined}
    >
      {(!management || sessions.length > 3 || query) && (
        <div className="flex shrink-0 items-center gap-2 rounded-md border border-[var(--color-border-primary)] bg-[var(--color-bg-secondary)] px-2 focus-within:border-[var(--ash-accent)]">
          <Icon name="search" size="sm" className="text-[var(--color-text-secondary)]" />
          <input
            ref={input}
            aria-label="搜索 SSH 会话"
            placeholder="名称、主机或用户名"
            title="仅有一个匹配项时，按 Enter 连接；按 Esc 清空搜索"
            spellCheck={false}
            value={query}
            className="h-9 min-w-0 flex-1 text-[13px] outline-none placeholder:text-[var(--color-text-secondary)]"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                if (!query && onDismiss) onDismiss()
                else clear()
              }
              if (e.key === 'Enter' && !e.repeat && term && results.length === 1) open(results[0])
            }}
          />
          {query && (
            <button aria-label="清空搜索" onClick={clear} className="cursor-pointer rounded p-1">
              <Icon name="x" size="sm" />
            </button>
          )}
        </div>
      )}
      <div className="min-h-0 space-y-1 overflow-y-auto pb-1">
        {!results.length && (
          <p role="status" className="py-3 text-center text-xs">
            没有匹配的会话，
            <button className="cursor-pointer underline" onClick={clear}>
              清空搜索
            </button>
          </p>
        )}
        {results.map((session) => {
          const status = tabs.find((tab) => tab.id === session.id)?.status
          const action = status === 'disconnected' ? '重连' : status ? '切换到' : '连接'
          const title = `${action} ${session.name} · ${address(session)}`
          return (
            <div
              key={session.id}
              className={`flex items-center rounded-lg border pr-1 motion-safe:transition-colors ${selected === session.id ? 'border-[var(--ash-accent)] bg-[var(--ash-accent-subtle)]' : 'border-transparent'}`}
            >
              <button
                onClick={() => open(session)}
                title={title}
                aria-label={title}
                data-indicator={status === 'connected' ? undefined : 'left'}
                aria-current={selected === session.id}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md p-2 text-left"
              >
                {!management && (
                  <Icon name="server" size="sm" className="text-[var(--color-text-secondary)]" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-[13px] font-medium">
                    <span className="truncate">{session.name}</span>
                    {status && (
                      <span className="shrink-0 text-xs font-normal">{labels[status]}</span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[12px] text-[var(--color-text-secondary)]">
                    {address(session)}
                  </span>
                </span>
                {status === 'connecting' ? (
                  <Icon name="loader-2" size="sm" className="motion-safe:animate-spin" />
                ) : management ? (
                  <Icon
                    name={status === 'connected' ? 'check-circle' : status ? 'refresh-cw' : 'zap'}
                    size="sm"
                    className={
                      status === 'connected'
                        ? 'text-[var(--color-success)]'
                        : 'text-[var(--ash-accent)]'
                    }
                  />
                ) : (
                  <span className="text-xs">连接</span>
                )}
              </button>
              {management && (
                <>
                  <button
                    onClick={() => management.onEdit(session)}
                    aria-label={`编辑 ${session.name}`}
                    title="编辑"
                    className="cursor-pointer rounded p-1.5 text-[var(--color-text-secondary)]"
                  >
                    <Icon name="pencil" size="sm" />
                  </button>
                  <button
                    onClick={() => management.onDelete(session)}
                    aria-label={`删除 ${session.name}`}
                    title="删除"
                    className="cursor-pointer rounded p-1.5 text-[var(--color-text-secondary)]"
                  >
                    <Icon name="trash-2" size="sm" />
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
