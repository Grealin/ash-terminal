import { Icon } from '@/components/Icon'
import { Splitter } from '@/components/Splitter'
import { useInitializeConfig, useLeftSideBar, useRightSideBar } from '@/hooks'
import { useAccentColor } from '@/hooks/useAccentColor'
import { useSplitter } from '@/hooks/useSplitter'
import { darkStateAtom } from '@/store'
import { useAtomValue } from 'jotai'
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react'
import { twMerge } from 'tailwind-merge'

// ===== RootLayout =====
export const RootLayout: React.FC<ComponentProps<'main'>> = ({ children, className, ...props }) => {
  const { loading } = useInitializeConfig()
  const isDark = useAtomValue(darkStateAtom)
  useAccentColor() // 应用强调色到全局 CSS 变量

  if (loading) {
    return (
      <main
        className={twMerge(
          'flex h-screen flex-col m-0 p-0 overflow-hidden bg-[var(--color-bg-primary)]',
          className
        )}
        {...props}
      >
        <div className="flex items-center justify-center h-full">
          <Icon
            name="loader-2"
            size="xl"
            className="animate-spin text-[var(--color-text-tertiary)]"
          />
        </div>
      </main>
    )
  }

  return (
    <main
      className={twMerge(
        'flex h-screen flex-col m-0 p-0 overflow-hidden bg-[var(--color-bg-primary)]',
        isDark && 'dark',
        className
      )}
      {...props}
    >
      {children}
    </main>
  )
}

// ===== MainContent (三栏 + 可拖拽分隔条) =====
type WorkspaceProps = ComponentProps<'div'> & { left: ReactNode; right: ReactNode }
const minWidth = 240
const defaultWidth = 320
const maxWidth = 480

export const MainContent: React.FC<WorkspaceProps> = ({
  left,
  right,
  children,
  className,
  ...props
}) => {
  const { visible: leftVisible } = useLeftSideBar()
  const { visible: rightVisible } = useRightSideBar()
  const [viewport, setViewport] = useState(window.innerWidth)
  useEffect(() => {
    const measure = (): void => setViewport(window.innerWidth)
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  // 缩小窗口只压缩显示宽度，不覆盖用户拖动设定的首选宽度。
  const [leftWidth, setLeftWidth] = useState(defaultWidth)
  const [rightWidth, setRightWidth] = useState(defaultWidth)
  const available = viewport - 316 - 2 * (Number(leftVisible) + Number(rightVisible))
  const budget = Math.max(available, 2 * minWidth)
  const excess = leftVisible && rightVisible ? Math.max(0, leftWidth + rightWidth - budget) : 0
  const leftSize = Math.max(
    minWidth,
    Math.min(leftWidth - Math.floor(excess / 2), budget - (rightVisible ? minWidth : 0))
  )
  const rightSize = Math.min(rightWidth, budget - (leftVisible ? leftSize : 0))
  const common = { minSize: minWidth, defaultSize: defaultWidth }
  const leftSplitter = useSplitter({
    ...common,
    currentSize: leftSize,
    maxSize: Math.min(maxWidth, budget - (rightVisible ? rightSize : 0)),
    onResize: (width) => {
      if (excess) setRightWidth(rightSize)
      setLeftWidth(width)
    }
  })
  const rightSplitter = useSplitter({
    ...common,
    reverse: true,
    currentSize: rightSize,
    maxSize: Math.min(maxWidth, budget - (leftVisible ? leftSize : 0)),
    onResize: (width) => {
      if (excess) setLeftWidth(leftSize)
      setRightWidth(width)
    }
  })
  return (
    <div className={twMerge('flex flex-1 min-h-0 overflow-hidden', className)} {...props}>
      <div
        hidden={!leftVisible}
        className="h-full shrink-0 overflow-hidden"
        style={{ width: leftSize }}
      >
        {left}
      </div>
      {leftVisible && <Splitter aria-label="左侧栏宽度" {...leftSplitter} />}
      <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden">{children}</div>
      {rightVisible && <Splitter aria-label="右侧栏宽度" {...rightSplitter} />}
      <div
        hidden={!rightVisible}
        className="h-full shrink-0 overflow-hidden"
        style={{ width: rightSize }}
      >
        {right}
      </div>
    </div>
  )
}

// ===== 子布局容器 =====
export const LeftSideBar: React.FC<ComponentProps<'div'>> = ({ children, className, ...props }) => (
  <div className={twMerge('flex flex-col h-full overflow-hidden', className)} {...props}>
    {children}
  </div>
)

export const CentralBar: React.FC<ComponentProps<'div'>> = ({ children, className, ...props }) => (
  <div
    className={twMerge('flex flex-col flex-1 h-full min-h-0 overflow-hidden', className)}
    {...props}
  >
    {children}
  </div>
)

export const RightSideBar: React.FC<ComponentProps<'div'>> = ({
  children,
  className,
  ...props
}) => (
  <div className={twMerge('flex flex-col h-full min-h-0 overflow-hidden', className)} {...props}>
    {children}
  </div>
)
