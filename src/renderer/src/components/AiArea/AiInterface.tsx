import { AIService } from '@/services'
import { AiEmpty } from './AiControls'
import './ai.css'
import { currentSessionIdAtom } from '@/store/SessionStore'
import {
  currentMessagesAtom,
  currentTaskAtom,
  currentThoughtAtom,
  isAiProcessingAtom,
  selectedTaskIdAtom,
  streamingMessageAtom
} from '@/store/TaskStore'
import { Task } from '@shared/models/Task'
import { useAtomValue, useSetAtom } from 'jotai'
import type { ComponentProps } from 'react'
import { useEffect, useState } from 'react'
import { twMerge } from 'tailwind-merge'
import { AiChatView } from './AiChatView'
import { AiHistoryView } from './AiHistoryView'
import { AiSettingsView } from './AiSettingsView'
import { AiTopBar } from './AiTopBar'

type ViewType = 'chat' | 'history' | 'settings'

export const AiInterfaceMain: React.FC<ComponentProps<'div'>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <div className={twMerge('flex flex-col flex-1 min-h-0', className)} {...props}>
      {children}
    </div>
  )
}

export const AiAgentContent: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewType>('chat')
  const [apiConfigError, setApiConfigError] = useState<string>('')

  const currentSessionId = useAtomValue(currentSessionIdAtom)
  const isProcessing = useAtomValue(isAiProcessingAtom)
  const setCurrentTask = useSetAtom(currentTaskAtom)
  const setCurrentMessages = useSetAtom(currentMessagesAtom)
  const setStreamingMessage = useSetAtom(streamingMessageAtom)
  const setCurrentThought = useSetAtom(currentThoughtAtom)
  const setIsProcessing = useSetAtom(isAiProcessingAtom)
  const setSelectedTaskId = useSetAtom(selectedTaskIdAtom)

  // 先准备本标签的 Agent，再挂载历史与聊天，防止订阅早于 Agent 创建。
  const [ready, setReady] = useState(!currentSessionId)
  useEffect(() => {
    if (!currentSessionId) return
    let cancelled = false
    const init = async (): Promise<void> => {
      await Promise.resolve()
      if (cancelled) return
      try {
        const task = await AIService.getCurrentTask(currentSessionId)
        if (cancelled) return
        setCurrentTask(
          task ?? {
            id: `temp-${Date.now()}`,
            sessionId: currentSessionId,
            name: '新任务',
            createdAt: Date.now(),
            messages: [],
            messageCount: 0
          }
        )
      } catch (error) {
        if (!cancelled) setApiConfigError(String(error))
      } finally {
        if (!cancelled) setReady(true)
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [currentSessionId, setCurrentTask])

  if (!ready)
    return <div className="p-3 text-sm text-[var(--color-text-secondary)]">正在加载会话…</div>

  const handleNewTask = async (): Promise<void> => {
    // 如果当前任务正在执行，先停止它
    if (isProcessing && currentSessionId) {
      try {
        await AIService.stopTask(currentSessionId)
      } catch (error) {
        console.error('Failed to stop current task:', error)
      }
    }

    // 创建临时 Task 对象
    const tempTask: Task = {
      id: `temp-${Date.now()}`,
      sessionId: currentSessionId || '',
      name: '新任务',
      createdAt: Date.now(),
      messages: [],
      messageCount: 0
    }

    // 设置临时任务并清空状态
    setCurrentTask(tempTask)
    setCurrentMessages([])
    setStreamingMessage('')
    setCurrentThought('')
    setIsProcessing(false)
    setSelectedTaskId(null) // 清空历史列表中的选中状态

    // 清空后端 Agent 状态
    if (currentSessionId) {
      try {
        await AIService.prepareNewTask(currentSessionId)
      } catch (error) {
        console.error('Failed to prepare new task:', error)
      }
    }

    // 切换到对话视图
    setCurrentView('chat')
  }

  return (
    <div className="ai-panel flex flex-col h-full bg-[var(--color-bg-primary)]">
      {/* 顶栏 */}
      <AiTopBar
        onViewChange={setCurrentView}
        currentView={currentView}
        onNewTask={currentSessionId ? handleNewTask : undefined}
        onApiError={setApiConfigError}
      />

      {/* 内容区域 */}
      <div className="flex-1 overflow-hidden">
        <div className={currentView === 'chat' ? 'h-full' : 'hidden'}>
          {!currentSessionId ? (
            <AiEmpty icon="message-square" title="AI 助手">
              <p className="max-w-[16em] text-[13px] leading-relaxed">
                连接主机后，在这里询问命令用法、分析日志或排查问题。
              </p>
              <button onClick={() => setCurrentView('settings')} className="ai-button">
                配置 AI 助手
              </button>
            </AiEmpty>
          ) : (
            <AiChatView
              apiConfigError={apiConfigError}
              onClearError={() => setApiConfigError('')}
              isVisible={currentView === 'chat'}
              onNavigateToSettings={() => setCurrentView('settings')}
            />
          )}
        </div>
        <div className={currentView === 'history' ? 'h-full' : 'hidden'}>
          <AiHistoryView
            onNewTask={handleNewTask}
            onViewChange={setCurrentView}
            isVisible={currentView === 'history'}
          />
        </div>
        <div className={currentView === 'settings' ? 'h-full' : 'hidden'}>
          {currentView === 'settings' && <AiSettingsView />}
        </div>
      </div>
    </div>
  )
}
