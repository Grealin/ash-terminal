import { Icon } from '@/components/Icon'
import { ConfirmModal } from '@/components/Modal/GeneralModal'
import { useModalSession, useToast } from '@/hooks'
import { SSHService } from '@/services'
import {
  activeTerminalSessionsAtom,
  selectedTabIdAtom,
  openTabAtom,
  editingSessionAtom,
  sessionsAtom
} from '@/store'
import { SSHConfig } from '@shared/models'
import type { SessionTab } from '@/store'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import type { ComponentProps } from 'react'
import { useEffect, useState } from 'react'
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
  const [sessions, setSessions] = useAtom(sessionsAtom)
  const currentSessionId = useAtomValue(selectedTabIdAtom)
  const tabs = useAtomValue(activeTerminalSessionsAtom)
  const openTab = useSetAtom(openTabAtom)
  const findTab = (id: string): SessionTab | undefined => tabs.find((tab) => tab.id === id)
  const [, setEditingSession] = useAtom(editingSessionAtom)
  const { openModal } = useModalSession()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingDeleteSession, setPendingDeleteSession] = useState<SSHConfig | null>(null)
  const toast = useToast()

  // 初始化加载会话列表
  useEffect(() => {
    const loadSessions = async (): Promise<void> => {
      try {
        const sessionList = await SSHService.getSessions()
        setSessions(sessionList)
      } catch (error) {
        console.error('Failed to load sessions:', error)
      }
    }
    loadSessions()
  }, [setSessions])

  const handleCreateSession = (): void => {
    setEditingSession(null)
    openModal()
  }

  const handleEditSession = (session: SSHConfig): void => {
    if (findTab(session.id)) {
      toast.simple('请先关闭该会话的标签页再编辑', { type: 'warning' })
      return
    }
    setEditingSession(session)
    openModal()
  }

  // 触发删除确认
  const handleAskDelete = (session: SSHConfig): void => {
    if (findTab(session.id)) {
      toast.simple('请先关闭该会话的标签页再删除', { type: 'warning' })
      return
    }
    setPendingDeleteSession(session)
    setConfirmOpen(true)
  }

  // 确认删除
  const handleConfirmDelete = async (): Promise<void> => {
    if (!pendingDeleteSession) return
    const sessionId = pendingDeleteSession.id
    if (findTab(sessionId)) {
      setConfirmOpen(false)
      setPendingDeleteSession(null)
      toast.simple('请先关闭该会话的标签页再删除', { type: 'warning' })
      return
    }
    try {
      await SSHService.deleteSession(sessionId)
      setSessions((prev) => prev.filter((s) => s.id !== sessionId))
    } catch (error) {
      console.error('Failed to delete session:', error)
    } finally {
      setConfirmOpen(false)
      setPendingDeleteSession(null)
    }
  }

  return (
    <div className="flex flex-col h-full p-3 pb-0 bg-[var(--color-bg-primary)] ">
      {/* 头部 */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-[13px] font-medium text-[var(--color-text-primary)]">SSH 会话</h3>
        <button
          onClick={handleCreateSession}
          className="flex items-center justify-center w-6 h-6 rounded-[var(--radius-md)] bg-[var(--ash-accent)] hover:opacity-90 text-white transition-colors"
          title="创建新会话"
        >
          <Icon name="plus" size="sm" />
        </button>
      </div>

      {/* 会话列表 */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-2 -mr-3 pr-3">
        {sessions.map((session) => (
          <div
            key={session.id}
            className={twMerge(
              'p-2 rounded-lg border transition-all cursor-pointer',
              currentSessionId === session.id
                ? 'border-[var(--ash-accent)] bg-[var(--ash-accent)]/10'
                : 'border-gray-200 dark:border-[var(--color-border-primary)] hover:border-gray-300 dark:hover:border-gray-600'
            )}
          >
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm text-[var(--color-text-primary)] truncate">
                  {session.name}
                  {findTab(session.id)?.status === 'connected' && (
                    <span className="ml-2 text-xs text-[var(--color-success)]">已连接</span>
                  )}
                </div>
                <div className="text-xs text-[var(--color-text-tertiary)] truncate">
                  {session.username}@{session.host}:{session.port}
                </div>
              </div>
              <div className="flex items-center space-x-1 ml-2">
                <button
                  onClick={() => openTab(session)}
                  className="p-1 rounded text-green-600 hover:bg-green-100 dark:hover:bg-green-900/20"
                  title={findTab(session.id)?.status === 'connected' ? '切换到该终端' : '连接'}
                >
                  {findTab(session.id)?.status === 'connecting' ? (
                    <Icon name="loader-2" size="sm" className="animate-spin" />
                  ) : (
                    <Icon name="zap" size="sm" />
                  )}
                </button>
                <button
                  onClick={() => handleEditSession(session)}
                  className="p-1 rounded text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="编辑"
                >
                  <Icon name="pencil" size="sm" />
                </button>
                <button
                  onClick={() => handleAskDelete(session)}
                  className="p-1 rounded text-red-500 hover:bg-red-100 dark:hover:bg-red-900/20 transition-colors"
                  title="删除"
                >
                  <Icon name="trash-2" size="sm" />
                </button>
              </div>
            </div>
          </div>
        ))}
        {sessions.length === 0 && (
          <div className="text-center text-[var(--color-text-tertiary)] text-sm py-8">
            暂无 SSH 会话配置
          </div>
        )}
      </div>
      {/* 确认删除对话框 */}
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => {
          setConfirmOpen(false)
          setPendingDeleteSession(null)
        }}
        onConfirm={handleConfirmDelete}
        title="确认删除"
        message={`确定要删除会话${pendingDeleteSession ? `「${pendingDeleteSession.name}」` : ''}吗？该会话的 AI 历史也将删除，无法撤销。`}
        confirmText="删除"
        cancelText="取消"
      />
      {/* 全局 Toast 已接管，无需本地 SimpleToast */}
    </div>
  )
}
