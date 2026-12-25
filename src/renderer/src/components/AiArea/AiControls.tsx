import { Icon, type IconName } from '@/components/Icon'
import type { ComponentProps } from 'react'

export function AiIconButton({
  icon,
  title,
  ...props
}: ComponentProps<'button'> & { icon: IconName; title: string }): React.JSX.Element {
  return (
    <button type="button" className="ai-icon" title={title} aria-label={title} {...props}>
      <Icon name={icon} size="sm" />
    </button>
  )
}

export function AiEmpty({
  icon,
  title,
  children
}: {
  icon: IconName
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3 py-5 text-center text-[13px] text-[var(--color-text-secondary)]">
      <span className="rounded-xl bg-[var(--ash-accent-subtle)] p-3 text-[var(--color-text-primary)]">
        <Icon name={icon} size="lg" strokeWidth={1.6} />
      </span>
      <h3 className="text-base font-semibold text-[var(--color-text-primary)]">{title}</h3>
      {children}
    </div>
  )
}
