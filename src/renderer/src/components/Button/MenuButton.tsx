import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'

export const MenuButton: React.FC<ComponentProps<'button'>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <button
      data-indicator="left"
      className={twMerge(
        'text-[var(--color-text-secondary)] text-[13px] text-left pl-4 py-1',
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}
