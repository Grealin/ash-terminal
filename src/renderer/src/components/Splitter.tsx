import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'

export interface SplitterProps extends ComponentProps<'div'> {
  direction?: 'horizontal' | 'vertical'
}

export const Splitter: React.FC<SplitterProps> = ({
  direction = 'horizontal',
  className,
  ...props
}) => (
  <div
    className={twMerge(
      'relative z-10 shrink-0 touch-none bg-[var(--color-border-primary)] before:absolute motion-safe:transition-colors',
      direction === 'horizontal'
        ? 'w-[2px] cursor-col-resize before:inset-y-0 before:-inset-x-1'
        : 'h-[2px] cursor-row-resize before:inset-x-0 before:-inset-y-1',
      'hover:bg-[var(--ash-accent)] focus-visible:bg-[var(--ash-accent)] active:bg-[var(--ash-accent)]',
      className
    )}
    {...props}
  />
)
