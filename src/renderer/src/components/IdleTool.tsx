import { Icon, type IconName } from './Icon'

export function IdleTool({ icon, title }: { icon: IconName; title: string }): React.JSX.Element {
  return (
    <div className="flex h-full items-center gap-2 bg-[var(--color-bg-secondary)] px-4 text-[var(--color-text-secondary)]">
      <Icon name={icon} size="sm" />
      <span className="text-[13px] font-medium text-[var(--color-text-primary)]">{title}</span>
      <span className="ml-auto text-[12px]">连接后可用</span>
    </div>
  )
}
