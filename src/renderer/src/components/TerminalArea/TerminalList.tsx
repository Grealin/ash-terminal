import { SessionLauncher } from '../SessionManager/SessionLauncher'
import { Icon } from '@/components/Icon'
import { useConfig, useTerminalConnection } from '@/hooks'
import { SSHService } from '@/services'
import {
  activeTerminalSessionsAtom,
  closeTabAtom,
  darkStateAtom,
  openTabAtom,
  selectedTabAtom,
  selectedTabIdAtom,
  pendingToolApprovalAtom,
  type SessionTab
} from '@/store'
import { useAtomValue, useSetAtom } from 'jotai'
import type { ComponentProps } from 'react'
import { useEffect, useMemo, useRef } from 'react'
import { twMerge } from 'tailwind-merge'
import { Terminal } from 'xterm'
import { FitAddon } from 'xterm-addon-fit'

export const TerminalListMain: React.FC<ComponentProps<'div'>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <div
      className={twMerge(
        'flex-[2] min-h-0 overflow-hidden border-b border-[var(--color-border-primary)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

const labels = { connecting: '连接中', connected: '已连接', disconnected: '已断开' }

function TabButton({ tab, active }: { tab: SessionTab; active: boolean }): React.JSX.Element {
  const select = useSetAtom(selectedTabIdAtom)
  const close = useSetAtom(closeTabAtom)
  const approval = useAtomValue(pendingToolApprovalAtom, { store: tab.store })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])
  return (
    <div
      ref={ref}
      className={twMerge(
        'flex shrink-0 items-center border-r border-r-[var(--color-border-primary)] border-t-2 border-t-transparent px-1',
        active
          ? 'bg-[var(--color-bg-primary)] border-t-[var(--ash-accent)] text-[var(--color-text-primary)] font-medium'
          : 'text-[var(--color-text-secondary)]'
      )}
    >
      <button
        data-indicator="bottom"
        aria-pressed={active}
        title={`${tab.name} · ${labels[tab.status]}`}
        onClick={() => select(tab.id)}
        className="flex h-full items-center gap-2 px-2 min-w-0"
      >
        {tab.status === 'connecting' ? (
          <Icon name="loader-2" size="sm" className="motion-safe:animate-spin" />
        ) : tab.status === 'connected' ? (
          <span className="font-mono text-[var(--color-success)]">&gt;_</span>
        ) : (
          <span>已断开</span>
        )}
        <span className="max-w-40 truncate">{tab.name}</span>
        {approval && tab.status === 'connected' && (
          <span className="text-[var(--color-warning)]">待审批</span>
        )}
      </button>
      <button
        aria-label={`关闭 ${tab.name}`}
        title="断开并关闭标签"
        className="p-1.5 rounded"
        onClick={() => close(tab.id)}
      >
        <Icon name="x" size="sm" />
      </button>
    </div>
  )
}

export const TerminalListContent: React.FC = () => {
  const tabs = useAtomValue(activeTerminalSessionsAtom)
  const selected = useAtomValue(selectedTabAtom)
  const open = useSetAtom(openTabAtom)
  const close = useSetAtom(closeTabAtom)
  const { config: preferences } = useConfig()
  return (
    <div className="flex flex-col h-full bg-[var(--color-terminal-bg)]">
      <div className="flex h-[42px] shrink-0 text-[13px] text-[var(--color-text-primary)] border-b border-[var(--color-border-primary)] bg-[var(--color-bg-secondary)]">
        <nav
          aria-label="终端标签"
          className="flex flex-1 min-w-0 overflow-x-auto overflow-y-hidden"
        >
          {!selected && (
            <span className="my-auto flex items-center gap-2 px-4 font-semibold">
              <span aria-hidden="true" className="font-mono text-base text-[var(--ash-accent)]">
                &gt;_
              </span>
              终端
            </span>
          )}
          {tabs.map((tab) => (
            <TabButton key={tab.id} tab={tab} active={selected === tab} />
          ))}
        </nav>
        {selected && (
          <div className="flex shrink-0 items-center px-2 gap-1">
            {selected.status !== 'connecting' && (
              <button className="px-2 py-1 rounded" onClick={() => open(selected.config, true)}>
                重连
              </button>
            )}
            <button className="px-2 py-1 rounded" onClick={() => close(selected.id)}>
              {selected.status === 'connecting'
                ? '取消'
                : selected.status === 'connected'
                  ? '断开'
                  : '关闭'}
            </button>
          </div>
        )}
      </div>
      <div className="relative flex-1 min-h-0 xterm-text-selectable">
        {!selected && <SessionLauncher />}
        {tabs.map((tab) => (
          <TerminalPane
            key={tab.generation}
            tab={tab}
            active={selected === tab}
            fontSize={preferences?.terminal?.fontSize ?? 14}
          />
        ))}
      </div>
    </div>
  )
}

function TerminalPane({
  tab,
  active,
  fontSize
}: {
  tab: SessionTab
  active: boolean
  fontSize: number
}): React.JSX.Element {
  const isDark = useAtomValue(darkStateAtom)
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<Terminal | null>(null)
  const addon = useRef<FitAddon | null>(null)
  // 终端主题配置 - 使用 useMemo 缓存避免重复创建
  const terminalTheme = useMemo(
    () =>
      isDark
        ? {
            background: '#16181D',
            foreground: '#ECEEF0',
            cursor: '#ECEEF0',
            selectionBackground: 'rgba(236, 238, 240, 0.25)',
            selectionForeground: '#16181D',
            black: '#1e293b', // slate-800
            red: '#ef4444', // red-500
            green: '#22c55e', // green-500
            yellow: '#eab308', // yellow-500
            blue: '#3b82f6', // blue-500
            magenta: '#a855f7', // purple-500
            cyan: '#06b6d4', // cyan-500
            white: '#cbd5e1', // slate-300
            brightBlack: '#64748b', // slate-500
            brightRed: '#f87171', // red-400
            brightGreen: '#4ade80', // green-400
            brightYellow: '#facc15', // yellow-400
            brightBlue: '#60a5fa', // blue-400
            brightMagenta: '#c084fc', // purple-400
            brightCyan: '#22d3ee', // cyan-400
            brightWhite: '#f1f5f9' // slate-100
          }
        : {
            background: '#FFFFFF',
            foreground: '#1A1D23',
            cursor: '#1A1D23',
            selectionBackground: 'rgba(26, 29, 35, 0.2)',
            selectionForeground: '#ffffff',
            black: '#1e293b',
            red: '#dc2626', // red-600
            green: '#16a34a', // green-600
            yellow: '#ca8a04', // yellow-600
            blue: '#2563eb', // blue-600
            magenta: '#9333ea', // purple-600
            cyan: '#0891b2', // cyan-600
            white: '#475569', // slate-600
            brightBlack: '#64748b', // slate-500
            brightRed: '#ef4444', // red-500
            brightGreen: '#22c55e', // green-500
            brightYellow: '#eab308', // yellow-500
            brightBlue: '#3b82f6', // blue-500
            brightMagenta: '#a855f7', // purple-500
            brightCyan: '#06b6d4', // cyan-500
            brightWhite: '#1e293b' // slate-800
          },
    [isDark]
  )

  useEffect(() => {
    const element = container.current
    if (!element) return
    const terminal = new Terminal({
      lineHeight: 1.2,
      cursorBlink: true,
      convertEol: true,
      allowProposedApi: true
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(element)
    terminal.attachCustomKeyEventHandler((event) => {
      if (!event.ctrlKey || !event.shiftKey) return true
      if (event.key === 'A') {
        terminal.selectAll()
        return false
      }
      if (event.key === 'C') {
        if (terminal.hasSelection())
          void navigator.clipboard.writeText(terminal.getSelection()).catch(console.warn)
        return false
      }
      return true
    })
    instance.current = terminal
    addon.current = fit
    return () => {
      instance.current = null
      addon.current = null
      terminal.dispose()
      element.replaceChildren()
    }
  }, [])

  useTerminalConnection(tab, instance)
  useEffect(() => {
    const terminal = instance.current
    const element = container.current
    if (!terminal || !element || !active) return
    terminal.options.theme = terminalTheme
    terminal.options.fontSize = fontSize
    let frame = 0
    const resize = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!element.clientWidth || !element.clientHeight) return
        addon.current?.fit()
        if (tab.status === 'connected')
          void SSHService.resizeShell(tab.id, terminal.cols, terminal.rows).catch(console.warn)
      })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [active, tab.id, tab.status, terminalTheme, fontSize])
  useEffect(() => {
    if (active) instance.current?.focus()
    else instance.current?.blur()
  }, [active])
  return <div ref={container} className={active ? 'absolute inset-0' : 'hidden'} />
}
