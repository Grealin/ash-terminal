import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'

export const TopButton: React.FC<ComponentProps<'button'>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <button
      data-indicator="bottom"
      className={twMerge('text-[var(--color-text-secondary)] text-[13px] px-3 py-2.5', className)}
      {...props}
    >
      {children}
    </button>
  )
}
