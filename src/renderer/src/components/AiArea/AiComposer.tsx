import { ArrowUp, Square } from 'lucide-react'
import type { AiProviderConfig } from '@shared/models'
import type { RefObject } from 'react'

export type RunMode = 'ask' | 'agent'
interface Props {
  input: RefObject<HTMLTextAreaElement | null>
  value: string
  onChange: (value: string) => void
  mode: RunMode
  onMode: (mode: RunMode) => void
  providers: AiProviderConfig[]
  selected: string
  onProvider: (id: string) => void
  busy: boolean
  onSend: () => void
  onStop: () => void
  onSettings?: () => void
}

export function AiComposer({
  input,
  value,
  onChange,
  mode,
  onMode,
  providers,
  selected,
  onProvider,
  busy,
  onSend,
  onStop,
  onSettings
}: Props): React.JSX.Element {
  const provider = providers.find((p) => p.id === selected)
  const canSend = !!value.trim() && !!provider && !busy
  return (
    <div className="ai-composer">
      <div className="flex items-center justify-between gap-1 px-2 pt-2">
        <div className="ai-segments" role="group" aria-label="对话模式">
          {(['agent', 'ask'] as const).map((item) => (
            <button
              key={item}
              aria-pressed={mode === item}
              disabled={busy}
              title={item === 'agent' ? '允许使用工具' : '仅回答问题'}
              onClick={() => onMode(item)}
            >
              {item === 'agent' ? 'Agent' : 'Ask'}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--color-text-secondary)]">
          {mode === 'agent' ? '可调用工具' : '仅回答'}
        </span>
      </div>
      <textarea
        ref={input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        readOnly={busy}
        spellCheck={false}
        aria-label="输入消息"
        placeholder={busy ? '正在生成回复…' : '输入问题，Shift + Enter 换行'}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229)
            return
          e.preventDefault()
          if (canSend && !e.repeat) onSend()
        }}
      />
      <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-primary)] p-2">
        {providers.length ? (
          <select
            aria-label="选择 AI 供应商"
            disabled={busy}
            className="min-w-0 flex-1 truncate"
            value={provider?.id ?? ''}
            title={provider ? `${provider.configName} · ${provider.model}` : '选择供应商'}
            onChange={(e) => onProvider(e.target.value)}
          >
            {!provider && (
              <option disabled value="">
                选择供应商
              </option>
            )}
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.configName} · {p.model}
              </option>
            ))}
          </select>
        ) : (
          <button className="ai-button" onClick={onSettings}>
            配置供应商
          </button>
        )}
        {busy ? (
          <button
            className="ai-send ai-stop"
            aria-label="停止生成"
            title="停止生成"
            onClick={onStop}
          >
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button
            className="ai-send"
            disabled={!canSend}
            aria-label="发送消息"
            title="发送消息 (Enter)"
            onClick={onSend}
          >
            <ArrowUp size={18} />
          </button>
        )}
      </div>
    </div>
  )
}
