import { Icon } from '@/components/Icon'
import { ConfirmModal } from '@/components/Modal/GeneralModal'
import { SessionDirectory } from './SessionDirectory'
import { useToast } from '@/hooks'
import { SSHService } from '@/services'
import { activeTerminalSessionsAtom, openSessionEditorAtom, sessionsAtom } from '@/store'
import { SSHConfig } from '@shared/models'
import type { SessionTab } from '@/store'
import { useAtomValue, useSetAtom } from 'jotai'
import type { ComponentProps } from 'react'
import { useState } from 'react'
import { twMerge } from 'tailwind-merge'

export const SessionListMain: React.FC<ComponentProps<'div'>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <div
      className={twMerge(
        'flex flex-col flex-1 min-h-0 border-b border-[var(--color-border-primary)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export const SessionListContent: React.FC = () => {
  const setSessions = useSetAtom(sessionsAtom)
  const tabs = useAtomValue(activeTerminalSessionsAtom)
  const findTab = (id: string): SessionTab | undefined => tabs.find((tab) => tab.id === id)
  const editSession = useSetAtom(openSessionEditorAtom)
  const [pendingDeleteSession, setPendingDeleteSession] = useState<SSHConfig | null>(null)
  const toast = useToast()

  const handleEditSession = (session: SSHConfig): void => {
    if (findTab(session.id)) {
      toast.simple('请先关闭该会话的标签页再编辑', { type: 'warning' })
      return
    }
    editSession(session)
  }

  // 触发删除确认
  const handleAskDelete = (session: SSHConfig): void => {
    if (findTab(session.id)) {
      toast.simple('请先关闭该会话的标签页再删除', { type: 'warning' })
      return
    }
    setPendingDeleteSession(session)
  }

  // 确认删除
  const handleConfirmDelete = async (): Promise<void> => {
    if (!pendingDeleteSession) return
    const sessionId = pendingDeleteSession.id
    if (findTab(sessionId)) {
      setPendingDeleteSession(null)
      toast.simple('请先关闭该会话的标签页再删除', { type: 'warning' })
      return
    }
    try {
      await SSHService.deleteSession(sessionId)
      setSessions((prev) => prev.filter((s) => s.id !== sessionId))
    } catch (error) {
      console.error('Failed to delete session:', error)
      toast.simple('删除失败，请重试', { type: 'error' })
    }
  }

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      <div className="flex h-[42px] shrink-0 items-center justify-between border-b border-[var(--color-border-primary)] bg-[var(--color-bg-secondary)] px-3">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold">
          <Icon name="server" size="sm" />
          SSH 会话
        </h3>
        <button
          onClick={() => editSession(null)}
          aria-label="新建 SSH 会话"
          title="新建 SSH 会话"
          className="flex items-center gap-1 px-2 h-8 rounded-md cursor-pointer"
        >
          <Icon name="plus" size="sm" /> <span className="text-[12px]">新建</span>
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-3 pt-3">
        <SessionDirectory management={{ onEdit: handleEditSession, onDelete: handleAskDelete }} />
      </div>
      <ConfirmModal
        isOpen={!!pendingDeleteSession}
        onClose={() => setPendingDeleteSession(null)}
        onConfirm={handleConfirmDelete}
        title="确认删除"
        message={`确定要删除会话${pendingDeleteSession ? `「${pendingDeleteSession.name}」` : ''}吗？该会话的 AI 历史也将删除，无法撤销。`}
        confirmText="删除"
        cancelText="取消"
      />
    </div>
  )
}
