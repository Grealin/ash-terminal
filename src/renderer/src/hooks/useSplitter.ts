import { useRef, type ComponentProps } from 'react'

interface SplitterOptions {
  minSize: number
  maxSize: number
  currentSize: number
  onResize: (size: number) => void
  defaultSize: number
  reverse?: boolean
}

export function useSplitter({
  minSize,
  maxSize,
  currentSize,
  onResize,
  defaultSize,
  reverse
}: SplitterOptions): ComponentProps<'div'> {
  const start = useRef<number | null>(null)
  const sign = reverse ? -1 : 1
  const resize = (value: number): void => onResize(Math.max(minSize, Math.min(maxSize, value)))
  return {
    role: 'separator',
    tabIndex: 0,
    'aria-orientation': 'vertical',
    'aria-valuemin': minSize,
    'aria-valuemax': maxSize,
    'aria-valuenow': currentSize,
    title: '拖动或按左右方向键调整宽度，双击恢复默认宽度',
    onPointerDown(event) {
      if (event.button !== 0 || !event.isPrimary) return
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = event.clientX - sign * currentSize
    },
    onPointerMove(event) {
      if (start.current !== null && event.currentTarget.hasPointerCapture(event.pointerId))
        resize(sign * (event.clientX - start.current))
    },
    onLostPointerCapture() {
      start.current = null
    },
    onDoubleClick() {
      resize(defaultSize)
    },
    onKeyDown(event) {
      const sizes: Record<string, number> = {
        ArrowLeft: currentSize - sign * 16,
        ArrowRight: currentSize + sign * 16,
        Home: minSize,
        End: maxSize,
        Enter: defaultSize
      }
      if (!Object.hasOwn(sizes, event.key)) return
      event.preventDefault()
      resize(sizes[event.key])
    }
  }
}
