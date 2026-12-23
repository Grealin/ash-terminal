import { activeTerminalSessionsAtom, selectedTabIdAtom } from '@/store'
import { Provider, useAtomValue } from 'jotai'
import type { PropsWithChildren } from 'react'

// 同一标签在不同区域共享 store。只隐藏后台面板，保留草稿、目录、订阅和批命令计时器。
export function SessionPanels({
  children,
  modal
}: PropsWithChildren<{ modal?: boolean }>): React.JSX.Element {
  const tabs = useAtomValue(activeTerminalSessionsAtom)
  const selected = useAtomValue(selectedTabIdAtom)
  const ready = tabs.filter((tab) => tab.status === 'connected')
  return (
    <>
      {ready.map((tab) => (
        <Provider key={tab.generation} store={tab.store}>
          <div className={tab.id !== selected ? 'hidden' : modal ? 'contents' : 'h-full min-h-0'}>
            {children}
          </div>
        </Provider>
      ))}
      {!modal && !ready.some((tab) => tab.id === selected) && <Provider>{children}</Provider>}
    </>
  )
}
