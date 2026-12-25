import { Icon } from '@/components/Icon'
import { ConfirmModal } from '@/components/Modal'
import { useToast } from '@/hooks'
import { AIService } from '@/services'
import { currentSessionIdAtom } from '@/store/SessionStore'
import {
  currentMessagesAtom,
  currentTaskAtom,
  currentThoughtAtom,
  isAiProcessingAtom,
  selectedTaskIdAtom,
  streamingMessageAtom,
  tasksAtom
} from '@/store/TaskStore'
import { Task } from '@shared/models/Task'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { useEffect, useState } from 'react'
import { AiEmpty, AiIconButton } from './AiControls'

interface AiHistoryViewProps {
  onViewChange?: (view: 'chat' | 'history' | 'settings') => void
  isVisible?: boolean
  onNewTask: () => void
}

export const AiHistoryView: React.FC<AiHistoryViewProps> = ({
  onViewChange,
  isVisible,
  onNewTask
}) => {
  const currentSessionId = useAtomValue(currentSessionIdAtom)
  const [tasks, setTasks] = useAtom(tasksAtom)
  const setCurrentTask = useSetAtom(currentTaskAtom)
  const setCurrentMessages = useSetAtom(currentMessagesAtom)
  const setStreamingMessage = useSetAtom(streamingMessageAtom)
  const setCurrentThought = useSetAtom(currentThoughtAtom)
  const isProcessing = useAtomValue(isAiProcessingAtom)
  const setIsProcessing = useSetAtom(isAiProcessingAtom)
  const [selectedTaskId, setSelectedTaskId] = useAtom(selectedTaskIdAtom)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingDeleteTask, setPendingDeleteTask] = useState<Task | null>(null)
  const [searchText, setSearchText] = useState('')
  const [clearAllConfirmOpen, setClearAllConfirmOpen] = useState(false)
  const toast = useToast()

  // 根据搜索文本筛选任务列表
  const filteredTasks = searchText.trim()
    ? tasks.filter((task) => task.name.toLowerCase().includes(searchText.toLowerCase().trim()))
    : tasks

  const handleRefresh = async (): Promise<void> => {
    if (!currentSessionId || isLoading) return

    try {
      setIsLoading(true)
      const taskList = await AIService.getTaskList(currentSessionId)
      setTasks(taskList)
    } catch {
      toast.error('刷新失败，请重试')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (!currentSessionId || !isVisible) return
    void handleRefresh()
    return AIService.onTaskSwitched(currentSessionId, () => {
      void handleRefresh()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSessionId, isVisible])

  const handleSwitchTask = async (taskId: string): Promise<void> => {
    if (!currentSessionId || isLoading) return
    try {
      setIsLoading(true)

      // 如果当前任务正在执行，先停止它
      if (isProcessing) {
        try {
          await AIService.stopTask(currentSessionId)
        } catch (error) {
          console.error('Failed to stop current task:', error)
        }
      }

      const task = await AIService.switchTask(currentSessionId, taskId)
      // 更新当前任务状态，触发对话视图加载消息
      setCurrentTask(task)
      setSelectedTaskId(taskId)
      // 清空临时状态（切换任务时不应有流式输出或思考过程）
      setStreamingMessage('')
      setCurrentThought('')
      setIsProcessing(false)
      // 自动切换到对话视图
      onViewChange?.('chat')
    } catch {
      toast.error('无法打开对话，请重试')
    } finally {
      setIsLoading(false)
    }
  }

  // 触发删除确认
  const handleAskDelete = (task: Task): void => {
    setPendingDeleteTask(task)
    setConfirmOpen(true)
  }

  // 确认删除
  const handleConfirmDelete = async (): Promise<void> => {
    if (!currentSessionId || !pendingDeleteTask) return

    try {
      const deleted = await AIService.deleteTask(currentSessionId, pendingDeleteTask.id)
      if (deleted) {
        // 刷新任务列表
        const taskList = await AIService.getTaskList(currentSessionId)
        setTasks(taskList)
        if (selectedTaskId === pendingDeleteTask.id) {
          setSelectedTaskId(null)
          setCurrentTask(null)
        }
        toast.simple('任务已删除', { type: 'info' })
      }
    } catch (error) {
      console.error('Failed to delete task:', error)
      toast.simple('删除失败', { type: 'error' })
    } finally {
      setConfirmOpen(false)
      setPendingDeleteTask(null)
    }
  }

  const handleClearAllTasks = async (): Promise<void> => {
    if (!currentSessionId) return

    try {
      const deletedCount = await AIService.clearAllTasks(currentSessionId)
      setTasks([])
      setSelectedTaskId(null)
      setCurrentTask(null)
      setCurrentMessages([])
      setSearchText('')
      toast.simple(`已清空 ${deletedCount} 个任务`, { type: 'info' })
    } catch (error) {
      console.error('Failed to clear all tasks:', error)
      toast.simple('清空失败', { type: 'error' })
    } finally {
      setClearAllConfirmOpen(false)
    }
  }

  const handleStartEdit = (task: Task): void => {
    setEditingTaskId(task.id)
    setEditingName(task.name)
  }

  const handleCancelEdit = (): void => {
    setEditingTaskId(null)
    setEditingName('')
  }

  const handleSaveEdit = async (taskId: string): Promise<void> => {
    if (!currentSessionId || !editingName.trim()) {
      handleCancelEdit()
      return
    }

    try {
      const updated = await AIService.updateTaskName(currentSessionId, taskId, editingName.trim())
      if (updated) {
        // 刷新任务列表
        const taskList = await AIService.getTaskList(currentSessionId)
        setTasks(taskList)
        handleCancelEdit()
      }
    } catch {
      toast.error('重命名失败，请重试')
    }
  }

  const formatDate = (timestamp: number): string => {
    const date = new Date(timestamp)
    const today = new Date()
    const yesterday = new Date()
    yesterday.setDate(today.getDate() - 1)
    const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    if (date.toDateString() === today.toDateString()) return `今天 ${time}`
    if (date.toDateString() === yesterday.toDateString()) return `昨天 ${time}`
    return date.toLocaleDateString('zh-CN')
  }

  if (!currentSessionId)
    return (
      <AiEmpty icon="clock" title="历史对话">
        连接主机后可查看对应的对话记录。
      </AiEmpty>
    )
  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex items-center gap-1">
        <h3 className="mr-auto text-base font-semibold">
          历史对话 <span className="ai-muted">{tasks.length}</span>
        </h3>
        <AiIconButton
          icon={isLoading ? 'loader-2' : 'refresh-cw'}
          title="刷新对话"
          onClick={handleRefresh}
          disabled={isLoading}
        />
        {!!tasks.length && (
          <AiIconButton
            icon="trash-2"
            title="清空全部对话"
            onClick={() => setClearAllConfirmOpen(true)}
            disabled={isLoading}
          />
        )}
      </div>
      {!!tasks.length && (
        <div className="ai-search">
          <Icon name="search" size="sm" />
          <input
            aria-label="搜索对话"
            placeholder="搜索对话名称"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) setSearchText('')
            }}
          />
          {searchText && (
            <AiIconButton icon="x" title="清空搜索" onClick={() => setSearchText('')} />
          )}
        </div>
      )}
      <div className="-mr-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-3" aria-busy={isLoading}>
        {!filteredTasks.length &&
          !isLoading &&
          (tasks.length ? (
            <AiEmpty icon="search" title="没有匹配的对话">
              <button className="ai-button" onClick={() => setSearchText('')}>
                清空搜索
              </button>
            </AiEmpty>
          ) : (
            <AiEmpty icon="clock" title="暂无历史对话">
              <button className="ai-button" onClick={onNewTask}>
                开始新对话
              </button>
            </AiEmpty>
          ))}
        {filteredTasks.map((task) => (
          <div className="ai-card relative" data-current={task.id === selectedTaskId} key={task.id}>
            {editingTaskId === task.id ? (
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleSaveEdit(task.id)
                }}
              >
                <input
                  className="ai-field min-w-0 flex-1"
                  autoFocus
                  aria-label="对话名称"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !e.nativeEvent.isComposing) handleCancelEdit()
                  }}
                />
                <AiIconButton
                  icon="check"
                  title="保存名称"
                  type="submit"
                  disabled={!editingName.trim()}
                />
                <AiIconButton icon="x" title="取消重命名" onClick={handleCancelEdit} />
              </form>
            ) : (
              <>
                <button
                  data-indicator="left"
                  className="ai-history-open"
                  title={task.name}
                  aria-current={selectedTaskId === task.id}
                  disabled={isLoading}
                  onClick={() => handleSwitchTask(task.id)}
                >
                  <span className="flex items-start gap-1">
                    <span className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere] font-medium">
                      {task.name}
                    </span>
                    {selectedTaskId === task.id && <span className="ai-badge">当前</span>}
                  </span>
                  <span className="ai-muted mt-2 block pr-16">
                    {formatDate(task.createdAt)} · {task.messageCount ?? task.messages?.length ?? 0}{' '}
                    条消息
                  </span>
                </button>
                <div className="absolute right-2 bottom-2 flex items-center">
                  <AiIconButton
                    icon="pencil"
                    title="重命名"
                    onClick={() => handleStartEdit(task)}
                    disabled={isLoading}
                  />
                  <AiIconButton
                    icon="trash-2"
                    title="删除对话"
                    onClick={() => handleAskDelete(task)}
                    disabled={isLoading}
                  />
                </div>
              </>
            )}
          </div>
        ))}
      </div>
      {/* 确认删除对话框 */}
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => {
          setConfirmOpen(false)
          setPendingDeleteTask(null)
        }}
        onConfirm={handleConfirmDelete}
        title="确认删除"
        message={`确定要删除对话${pendingDeleteTask ? `「${pendingDeleteTask.name}」` : ''}吗？此操作不可撤销。`}
        confirmText="删除"
        cancelText="取消"
      />

      {/* 确认清空全部对话框 */}
      <ConfirmModal
        isOpen={clearAllConfirmOpen}
        onClose={() => setClearAllConfirmOpen(false)}
        onConfirm={handleClearAllTasks}
        title="确认清空"
        message={`确定要清空当前会话的全部 ${tasks.length} 条对话吗？所有对话记录将被永久删除，此操作不可撤销。`}
        confirmText="清空全部"
        cancelText="取消"
      />
    </div>
  )
}
