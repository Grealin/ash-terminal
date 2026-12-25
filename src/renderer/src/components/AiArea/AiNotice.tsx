import { Icon } from '@/components/Icon'
import { AiIconButton } from './AiControls'

export interface ChatNotice {
  title: string
  message?: string
  suggestion?: string
  tone?: 'error' | 'info' | 'retry'
  settings?: boolean
}

export function AiNotice({
  notice,
  onDismiss,
  onSettings
}: {
  notice: ChatNotice
  onDismiss?: () => void
  onSettings?: () => void
}): React.JSX.Element {
  const { title, message, suggestion, tone = 'error', settings } = notice
  return (
    <div className="ai-notice" role="status">
      <Icon
        name={tone === 'retry' ? 'loader-2' : tone === 'info' ? 'info' : 'alert-circle'}
        size="sm"
        className={
          tone === 'retry'
            ? 'motion-safe:animate-spin'
            : tone === 'error'
              ? 'text-[var(--color-error)]'
              : ''
        }
      />
      <div className="can-select min-w-0 flex-1">
        <p className="font-medium text-[var(--color-text-primary)]">{title}</p>
        {message && message !== title && <p>{message}</p>}
        {suggestion && <p>{suggestion}</p>}
        {settings && onSettings && (
          <button className="mt-1 underline underline-offset-2" onClick={onSettings}>
            前往设置
          </button>
        )}
      </div>
      {onDismiss && <AiIconButton icon="x" title="关闭提示" onClick={onDismiss} />}
    </div>
  )
}
