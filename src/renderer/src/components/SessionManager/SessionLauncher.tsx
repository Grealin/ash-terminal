import { Icon } from '@/components/Icon'
import {
  openSessionEditorAtom,
  rightSideBarVisibleAtom,
  sessionLoadAtom,
  sessionsAtom
} from '@/store'
import { useAtomValue, useSetAtom } from 'jotai'
import { useRef, useState } from 'react'
import { SessionDirectory } from './SessionDirectory'

function ConnectionMark(): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 200 88"
      width="200"
      height="88"
      aria-hidden="true"
      className="text-[var(--ash-accent)]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M78 45h45" strokeDasharray="3 6" />
      <circle cx="101" cy="45" r="3" fill="currentColor" />
      <g fill="var(--color-bg-primary)">
        <rect x="9" y="18" width="68" height="54" rx="8" />
        <rect x="125" y="19" width="64" height="22" rx="6" />
        <rect x="125" y="49" width="64" height="22" rx="6" />
      </g>
      <path d="M10 31h66M136 30h15m-15 30h15" opacity=".55" />
      <path d="M20 25h1m5 0h1m5 0h1M28 43l9 8-9 8m15 0h12M177 30h1m-1 30h1" strokeWidth="3" />
    </svg>
  )
}

export function SessionLauncher(): React.JSX.Element {
  const create = useSetAtom(openSessionEditorAtom)
  const count = useAtomValue(sessionsAtom).length
  const state = useAtomValue(sessionLoadAtom)
  const ready = state === 'ready'
  const sidebar = useAtomValue(rightSideBarVisibleAtom)
  const [choosing, setChoosing] = useState(false)
  const searchButton = useRef<HTMLButtonElement>(null)
  const showDirectory = sidebar ? ready && count > 0 && choosing : !ready || count > 0
  return (
    <section className="flex h-full flex-col items-center overflow-y-auto px-5 py-6 text-[var(--color-text-primary)]">
      <div className="my-auto flex w-full max-w-md flex-col items-center gap-4">
        {!showDirectory && <ConnectionMark />}
        <h2 className="text-xl font-semibold">
          {!ready || count ? '打开 SSH 终端' : '连接第一台主机'}
        </h2>
        {showDirectory ? (
          <div className="w-full rounded-xl border border-[var(--color-border-primary)] bg-[var(--color-bg-primary)] p-3 shadow-sm">
            <SessionDirectory
              onDismiss={
                sidebar
                  ? () => {
                      setChoosing(false)
                      searchButton.current?.focus()
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <p className="text-center text-sm leading-relaxed text-[var(--color-text-secondary)]">
            {!ready
              ? state === 'error'
                ? '在右侧重新加载已保存的会话，或新建会话。'
                : '正在读取已保存的会话…'
              : count
                ? '从右侧选择会话，或新建一个连接。'
                : '保存主机地址和登录方式，下次即可直接连接。'}
          </p>
        )}
        {(ready || sidebar) && (
          <div className="mt-1 flex flex-wrap justify-center gap-3 text-[13px] font-medium">
            {ready && count > 0 && sidebar && (
              <button
                ref={searchButton}
                aria-expanded={choosing}
                className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-[var(--color-border-primary)] bg-[var(--color-bg-primary)] px-4"
                onClick={() => setChoosing(!choosing)}
              >
                <Icon name={choosing ? 'arrow-left' : 'search'} size="sm" />
                {choosing ? '返回' : '查找会话'}
              </button>
            )}
            <button
              onClick={() => create(null)}
              className="flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-text-primary)] px-4 text-[var(--color-bg-primary)]"
            >
              <Icon name="plus" size="sm" />
              新建会话
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
