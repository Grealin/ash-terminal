import { Icon } from '@/components/Icon'
import { ToolApprovalCard } from './ToolApprovalCard'
import { ToolCallCard } from './ToolCallCard'
import { ToolCallGroup } from './ToolCallGroup'
import MarkdownRenderer from './MarkdownRenderer'
import { AIService, AiConfigService, ToolApprovalService } from '@/services'
import { AiNotice, type ChatNotice } from './AiNotice'
import { activeProviderIdAtom } from '@/store/AiConfigAtom'
import { currentSessionIdAtom } from '@/store/SessionStore'
import {
  currentMessagesAtom,
  currentTaskAtom,
  currentThoughtAtom,
  isAiProcessingAtom,
  selectedTaskIdAtom,
  pendingToolApprovalAtom,
  streamingMessageAtom
} from '@/store/TaskStore'
import type { AiProviderConfig } from '@shared/models'
import { AiMode, MessageRole } from '@shared/models'
import { AiErrorSeverity, AiTaskError } from '@shared/models/AiError'
import { Message } from '@shared/models/Task'
import { getDefaultStore, useAtom, useAtomValue, useSetAtom } from 'jotai'
import { useEffect, useRef, useState } from 'react'
import { AiComposer, type RunMode } from './AiComposer'
import { AiEmpty } from './AiControls'
import { pickCommonQuestions } from './commonQuestions'

function QuestionSuggestions({ onPick }: { onPick: (text: string) => void }): React.JSX.Element {
  const [questions] = useState(pickCommonQuestions)
  return (
    <AiEmpty icon="message-square" title="想了解这台主机的什么？">
      <p>选择一个问题，编辑后再发送。</p>
      {questions.map((text) => (
        <button key={text} className="ai-button w-full" onClick={() => onPick(text)}>
          {text}
        </button>
      ))}
    </AiEmpty>
  )
}

// 历史中的工具结果是序列化 JSON；保留非结构化的旧消息。
function parseToolResult(content: string | null): unknown {
  if (!content) return undefined
  try {
    const result = JSON.parse(content)
    if (typeof result?.success === 'boolean') return result
  } catch {
    // 旧记录可能是纯文本。
  }
  return content
}

interface ToolExecutionRecord {
  id: string
  name: string
  params: Record<string, any>
  result?: any
  timestamp: number
  status: 'calling' | 'completed'
  roundId: number
}

interface AiChatViewProps {
  apiConfigError?: string
  onClearError?: () => void
  isVisible?: boolean
  onNavigateToSettings?: () => void
}

export const AiChatView: React.FC<AiChatViewProps> = ({
  apiConfigError: externalApiConfigError,
  onClearError,
  isVisible,
  onNavigateToSettings
}) => {
  const [message, setMessage] = useState('')
  const [runMode, setRunMode] = useState<RunMode>('agent')
  const [providers, setProviders] = useState<AiProviderConfig[]>([])
  const [selectedProviderId, setSelectedProviderId] = useAtom(activeProviderIdAtom, {
    store: getDefaultStore()
  })
  const [toolExecutions, setToolExecutions] = useState<ToolExecutionRecord[]>([])
  const input = useRef<HTMLTextAreaElement>(null)
  const [notice, setNotice] = useState<ChatNotice | null>(null)
  const [retryNotice, setRetryNotice] = useState<{
    retry: number
    maxRetries: number
    deadline: number
  } | null>(null)
  const [retrySeconds, setRetrySeconds] = useState(0)

  const displayNotice: ChatNotice | null =
    notice ??
    (externalApiConfigError ? { title: '会话初始化失败', message: externalApiConfigError } : null)
  const clearNotice = (): void => {
    setNotice(null)
    onClearError?.()
  }

  const currentSessionId = useAtomValue(currentSessionIdAtom)
  const setSelectedTaskId = useSetAtom(selectedTaskIdAtom)
  const [currentTask, setCurrentTask] = useAtom(currentTaskAtom)
  const [messages, setMessages] = useAtom(currentMessagesAtom)
  const [isProcessing, setIsProcessing] = useAtom(isAiProcessingAtom)
  const [streamingMessage, setStreamingMessage] = useAtom(streamingMessageAtom)
  const [currentThought, setCurrentThought] = useAtom(currentThoughtAtom)
  const [pendingApproval, setPendingApproval] = useAtom(pendingToolApprovalAtom)

  const timeline = useRef<HTMLDivElement>(null)
  const [following, setFollowing] = useState(true)
  const eventCleanupRef = useRef<Array<() => void>>([])
  const listenersSetupRef = useRef(false)
  const taskIdRef = useRef<string | null>(null) // 跟踪上一个任务 ID
  const currentRoundIdRef = useRef(0) // 追踪当前 Agent 推理轮次，每次 handleSend 递增

  // 阅读历史时不让流式更新抢走滚动位置。
  useEffect(() => {
    const list = timeline.current
    if (list && following && isVisible) list.scrollTop = list.scrollHeight
  }, [
    messages,
    streamingMessage,
    currentThought,
    toolExecutions,
    following,
    isVisible,
    notice,
    externalApiConfigError
  ])

  useEffect(() => {
    if (!retryNotice) return
    const updateCountdown = (): void => {
      setRetrySeconds(Math.max(0, Math.ceil((retryNotice.deadline - Date.now()) / 1000)))
    }
    updateCountdown()
    const timer = setInterval(updateCountdown, 250)
    return () => clearInterval(timer)
  }, [retryNotice])

  useEffect(() => {
    if (!isVisible) return
    let cancelled = false
    const refresh = async (): Promise<void> => {
      try {
        const [list, active] = await Promise.all([
          AiConfigService.getProviders(),
          AiConfigService.getActiveProvider()
        ])
        if (cancelled) return
        setProviders(list)
        const id = active?.id ?? list[0]?.id ?? ''
        if (!active && id) await AiConfigService.setActiveProvider(id)
        if (!cancelled) setSelectedProviderId(id)
      } catch {
        if (!cancelled)
          setNotice({ title: '无法加载供应商', message: '请检查 AI 设置后重试。', settings: true })
      }
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [isVisible, setSelectedProviderId])

  // 监听 currentTask 变化，加载对应的消息列表
  useEffect(() => {
    if (!currentSessionId) {
      return
    }

    setFollowing(true)
    const newTaskId = currentTask?.id || null
    setSelectedTaskId(newTaskId?.startsWith('temp-') ? null : newTaskId)
    const oldTaskId = taskIdRef.current

    // 判断是否是临时任务升级为真实任务
    // 临时任务升级：旧任务是 temp-xxx，新任务不是 temp-xxx
    const isTempTaskUpgrade =
      oldTaskId?.startsWith('temp-') && newTaskId && !newTaskId.startsWith('temp-')

    // 只在真正的任务切换时清理监听器和资源
    // 临时任务升级为真实任务时，保持监听器继续工作
    if (!isTempTaskUpgrade) {
      cleanupEventListeners()
      if (oldTaskId) clearNotice()
      setPendingApproval(null)
      setStreamingMessage('')
      setCurrentThought('')
      setToolExecutions([])
    }

    // 更新任务 ID 引用
    taskIdRef.current = newTaskId

    if (!currentTask) {
      setMessages([])
      return
    }

    // 加载该任务的消息列表
    if (currentTask.messages) {
      setMessages(currentTask.messages)
    } else {
      // 临时任务或新任务，消息列表为空
      setMessages([])
    }

    // 清理函数：组件卸载或下次任务变化前执行
    // 这里不执行清理，因为已经在上面判断后执行了
    // 避免重复清理和清理时机错误
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTask?.id, currentSessionId]) // 监听任务 ID 和会话 ID 的变化

  // 清理事件监听器
  const cleanupEventListeners = (): void => {
    eventCleanupRef.current.forEach((cleanup) => cleanup())
    eventCleanupRef.current = []
    listenersSetupRef.current = false
  }

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      cleanupEventListeners()
    }
  }, [])

  // 监听工具审批请求
  useEffect(() => {
    if (!currentSessionId) return

    const unsubscribe = ToolApprovalService.onToolApprovalRequest(currentSessionId, (request) => {
      setPendingApproval({
        requestId: request.requestId,
        sessionId: request.sessionId,
        toolName: request.toolName,
        params: request.params,
        reason: request.reason
      })
    })

    return () => unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSessionId])

  const changeSelectedProviderId = async (providerId: string): Promise<void> => {
    try {
      await AiConfigService.setActiveProvider(providerId)
      setSelectedProviderId(providerId)
    } catch (error) {
      setNotice({ title: '切换供应商失败', message: String(error), settings: true })
    }
  }

  const handleSend = async (): Promise<void> => {
    if (!message.trim() || !currentSessionId || isProcessing) return

    clearNotice()
    setFollowing(true)
    currentRoundIdRef.current += 1

    const userMessage = message.trim()
    setMessage('')
    setIsProcessing(true)

    // 立即添加用户消息到对话列表
    const userMsg: Message = {
      id: `user-${Date.now()}`,
      taskId: currentTask?.id || '',
      role: MessageRole.USER,
      content: userMessage,
      createdAt: Date.now(),
      index: messages.length
    }
    setMessages((prev) => [...prev, userMsg])

    // 仅在第一次发送消息时设置监听器
    if (!listenersSetupRef.current) {
      // 先清理可能存在的旧监听器（确保清理彻底）
      cleanupEventListeners()
      listenersSetupRef.current = true

      // 设置新的监听器
      const streamCleanup = AIService.onTaskStream(currentSessionId, (data) => {
        setRetryNotice(null)
        setStreamingMessage((prev) => prev + data.content)
      })

      const thoughtCleanup = AIService.onTaskThought(currentSessionId, (data) => {
        setRetryNotice(null)
        setCurrentThought(data.content)
      })

      const answerCleanup = AIService.onTaskAnswer(currentSessionId, async () => {
        setRetryNotice(null)
        // 任务回答完成，重新加载任务获取最新消息
        try {
          const task = await AIService.getCurrentTask(currentSessionId)
          if (
            !listenersSetupRef.current ||
            (taskIdRef.current &&
              !taskIdRef.current.startsWith('temp-') &&
              taskIdRef.current !== task?.id)
          )
            return
          if (task && task.messages) {
            setToolExecutions([])
            setMessages(task.messages)
            // 如果当前是临时任务（ID 以 temp- 开头），替换为真实任务
            if (!currentTask || currentTask.id.startsWith('temp-')) {
              setCurrentTask(task)
            }
          }
        } catch (error) {
          console.error('Failed to reload task messages:', error)
        }
        setStreamingMessage('')
        setCurrentThought('')
      })

      const toolCallCleanup = AIService.onTaskToolCall(currentSessionId, (data) => {
        setRetryNotice(null)
        const recordId = `tool-${Date.now()}-${Math.random()}`
        const roundId = currentRoundIdRef.current
        setToolExecutions((prev) => [
          ...prev,
          {
            id: recordId,
            name: data.name,
            params: data.params,
            timestamp: Date.now(),
            status: 'calling',
            roundId
          }
        ])
      })

      const toolResultCleanup = AIService.onTaskToolResult(currentSessionId, (data) => {
        setRetryNotice(null)
        // Agent 按顺序执行工具；超时结果先于下一次模型回复到达。
        setPendingApproval((prev) => (prev?.toolName === data.name ? null : prev))
        setToolExecutions((prev) => {
          // 查找最近的匹配工具调用记录
          const lastCallIndex = [...prev]
            .reverse()
            .findIndex((record) => record.name === data.name && record.status === 'calling')

          if (lastCallIndex !== -1) {
            const actualIndex = prev.length - 1 - lastCallIndex
            const updated = [...prev]
            updated[actualIndex] = {
              ...updated[actualIndex],
              result: data.result,
              status: 'completed'
            }
            return updated
          }

          // 如果没找到对应的调用记录，创建一个新的完成记录
          return [
            ...prev,
            {
              id: `tool-${Date.now()}-${Math.random()}`,
              name: data.name,
              params: {},
              result: data.result,
              timestamp: Date.now(),
              status: 'completed',
              roundId: currentRoundIdRef.current
            }
          ]
        })
      })

      const taskDoneCleanup = AIService.onTaskDone(currentSessionId, () => {
        setRetryNotice(null)
        setIsProcessing(false)
        setPendingApproval(null)
      })

      const taskRetryCleanup = AIService.onTaskRetry(currentSessionId, (data) => {
        setRetryNotice({
          retry: data.retry,
          maxRetries: data.maxRetries,
          deadline: Date.now() + data.delayMs
        })
      })

      const taskErrorCleanup = AIService.onTaskError(currentSessionId, (error: AiTaskError) => {
        setRetryNotice(null)
        setIsProcessing(false)
        setPendingApproval(null)
        const cancelled = error.severity === AiErrorSeverity.CANCELLED
        if (cancelled) {
          setStreamingMessage('')
          setCurrentThought('')
        }
        setNotice({
          title: cancelled ? '已停止回答' : error.title || '回答失败',
          tone: cancelled ? 'info' : 'error',
          message: cancelled ? undefined : error.message,
          suggestion: cancelled ? undefined : error.suggestion,
          settings:
            error.suggestNavigateToSettings || error.severity === AiErrorSeverity.CONFIGURATION
        })
      })

      eventCleanupRef.current = [
        streamCleanup,
        thoughtCleanup,
        answerCleanup,
        toolCallCleanup,
        toolResultCleanup,
        taskDoneCleanup,
        taskRetryCleanup,
        taskErrorCleanup
      ]
    }

    try {
      const mode = runMode === 'agent' ? AiMode.AGENT : AiMode.ASK
      await AIService.askTask(currentSessionId, userMessage, mode)
    } catch (error) {
      console.error('Failed to send message:', error)
      const errorMessage = error instanceof Error ? error.message : String(error)
      setNotice({
        title: '发送失败',
        message: errorMessage,
        suggestion: '请检查配置后重试。',
        settings: true
      })
      setIsProcessing(false)
    }
  }

  const handleStop = async (): Promise<void> => {
    if (!currentSessionId) return
    const round = currentRoundIdRef.current
    try {
      await AIService.stopTask(currentSessionId)
      if (currentRoundIdRef.current !== round) return
      setRetryNotice(null)
      setPendingApproval(null)
      setIsProcessing(false)
      setStreamingMessage('')
      setCurrentThought('')
    } catch (error) {
      setNotice({ title: '停止失败', message: String(error) })
    }
  }

  const respondToApproval = async (approved: boolean): Promise<void> => {
    if (!pendingApproval) return
    const { requestId } = pendingApproval
    try {
      if (approved) await ToolApprovalService.approveToolExecution(requestId)
      else await ToolApprovalService.rejectToolExecution(requestId)
      setPendingApproval((prev) => (prev?.requestId === requestId ? null : prev))
    } catch (error) {
      setNotice({
        title: '提交审批失败',
        message: String(error),
        suggestion: '请重试，或停止本次回答。'
      })
    }
  }

  // 根据消息的时间戳查找对应的工具执行记录
  const findToolExecutionForMessage = (msg: Message): ToolExecutionRecord | undefined => {
    if (msg.role !== MessageRole.TOOL) return undefined

    // 查找时间戳最接近且在消息之前的已完成工具执行记录
    const matchingExecution = toolExecutions
      .filter((exec) => exec.status === 'completed' && exec.timestamp <= msg.createdAt)
      .sort(
        (a, b) => Math.abs(msg.createdAt - a.timestamp) - Math.abs(msg.createdAt - b.timestamp)
      )[0]

    return matchingExecution
  }

  // 获取所有已经与 TOOL 消息或 observation 消息绑定的工具执行记录 ID
  const getBoundToolExecutionIds = (): Set<string> => {
    const boundIds = new Set<string>()
    messages.forEach((msg) => {
      // TOOL 消息绑定的工具执行记录
      if (msg.role === MessageRole.TOOL) {
        const execution = findToolExecutionForMessage(msg)
        if (execution) {
          boundIds.add(execution.id)
        }
      }
      // observation 消息绑定的工具执行记录
      if (msg.role === MessageRole.USER && hasObservationTag(msg.content)) {
        const execution = toolExecutions
          .filter((exec) => exec.status === 'completed' && exec.timestamp <= msg.createdAt)
          .sort(
            (a, b) => Math.abs(msg.createdAt - a.timestamp) - Math.abs(msg.createdAt - b.timestamp)
          )[0]
        if (execution) {
          boundIds.add(execution.id)
        }
      }
    })
    return boundIds
  }

  // 获取未绑定的工具执行记录（用于实时显示）
  const getUnboundToolExecutions = (): ToolExecutionRecord[] => {
    const boundIds = getBoundToolExecutionIds()
    return toolExecutions.filter((exec) => !boundIds.has(exec.id))
  }

  // 将 unbound 工具执行记录按 roundId 分组
  const groupExecutionsByRound = (
    executions: ToolExecutionRecord[]
  ): Map<number, ToolExecutionRecord[]> => {
    const groups = new Map<number, ToolExecutionRecord[]>()
    executions.forEach((exec) => {
      const round = exec.roundId ?? 0
      if (!groups.has(round)) groups.set(round, [])
      groups.get(round)!.push(exec)
    })
    return groups
  }

  // 清理消息内容中的特殊标签
  const cleanMessageContent = (content: string | null): string => {
    if (!content) return ''
    let cleaned = content
    // 移除 <thought> 标签但保留内容
    cleaned = cleaned.replace(/<\/?thought>/g, '')
    // 移除 <action>...</action> 及其内容
    cleaned = cleaned.replace(/<action>[\s\S]*?<\/action>/g, '')
    // 移除 <final_answer> 标签但保留内容
    cleaned = cleaned.replace(/<\/?final_answer>/g, '')
    return cleaned.trim()
  }

  // 检测消息是否包含 observation 标签
  const hasObservationTag = (content: string | null): boolean => {
    if (!content) return false
    return /<observation>[\s\S]*?<\/observation>/i.test(content)
  }

  // 提取 observation 标签中的内容
  const extractObservationContent = (content: string | null): string => {
    if (!content) return ''
    const match = content.match(/<observation>([\s\S]*?)<\/observation>/i)
    return match ? match[1].trim() : ''
  }

  // ToolCallCard 已替代内联渲染，见 ./ToolCallCard.tsx

  const renderMessage = (msg: Message): React.JSX.Element => {
    if (msg.role === MessageRole.USER) {
      // 检查是否包含 observation 标签
      if (hasObservationTag(msg.content)) {
        const observationContent = extractObservationContent(msg.content)
        // 尝试查找对应的工具执行记录
        const toolExecution = toolExecutions
          .filter((exec) => exec.status === 'completed' && exec.timestamp <= msg.createdAt)
          .sort(
            (a, b) => Math.abs(msg.createdAt - a.timestamp) - Math.abs(msg.createdAt - b.timestamp)
          )[0]

        return (
          <div key={msg.id}>
            {toolExecution ? (
              <ToolCallCard
                toolName={toolExecution.name}
                params={toolExecution.params}
                result={toolExecution.result}
                status="completed"
              />
            ) : (
              <ToolCallCard
                toolName="unknown"
                params={{}}
                result={parseToolResult(observationContent)}
                status="completed"
              />
            )}
          </div>
        )
      }

      // 普通用户消息
      return (
        <div key={msg.id} className="flex justify-end mb-4">
          <div className="ai-question">
            <p className="can-select text-[13px] text-[var(--color-text-primary)] whitespace-pre-wrap leading-relaxed">
              {cleanMessageContent(msg.content)}
            </p>
          </div>
        </div>
      )
    } else if (msg.role === MessageRole.ASSISTANT) {
      const cleanedContent = cleanMessageContent(msg.content)
      const hasContent = cleanedContent.length > 0
      const hasToolCalls = msg.tool_calls && msg.tool_calls.length > 0

      // 如果既没有文本内容也没有工具调用，不渲染任何内容（防止空白气泡）
      if (!hasContent && !hasToolCalls) {
        return <div key={msg.id}></div>
      }

      // 过滤出真正的孤儿 tool_call：
      // - 有对应 TOOL 消息 → TOOL 分支负责渲染 → 不是孤儿
      // - 没有 TOOL 消息但有 toolExecutions 记录 → unbound 路径负责 → 不是孤儿
      // - 没有 TOOL 消息且没有 toolExecutions → 真正孤儿（如页面刷新后不完整数据）
      const orphanToolCalls = hasToolCalls
        ? msg.tool_calls!.filter((tc) => {
            const hasToolMsg = messages.some(
              (m) => m.role === MessageRole.TOOL && m.tool_call_id === tc.id
            )
            if (hasToolMsg) return false
            const hasExec = toolExecutions.some((e) => e.name === tc.function.name)
            return !hasExec
          })
        : []

      return (
        <div key={msg.id}>
          {/* 文本内容气泡（仅当有实际文本内容时显示） */}
          {hasContent && (
            <div className="mb-4">
              <div className="ai-answer">
                <div className="ai-author">
                  <Icon name="message-square" size="sm" /> AI 助手
                </div>
                <MarkdownRenderer content={cleanedContent} />
              </div>
            </div>
          )}
          {/* 历史孤儿 tool_call（无对应 TOOL 消息） */}
          {orphanToolCalls.map((tc) => {
            let params: Record<string, unknown> = {}
            try {
              params = JSON.parse(tc.function.arguments)
            } catch {
              /* keep empty */
            }
            return (
              <ToolCallCard
                key={tc.id}
                toolName={tc.function.name}
                params={params}
                status="completed"
              />
            )
          })}
        </div>
      )
    } else if (msg.role === MessageRole.TOOL) {
      const toolExecution = findToolExecutionForMessage(msg)

      // 从 assistant 消息的 tool_calls 中获取工具名和参数（历史回退数据源）
      const assistantMsg = messages.find(
        (m) =>
          m.role === MessageRole.ASSISTANT &&
          msg.tool_call_id &&
          m.tool_calls?.some((tc) => tc.id === msg.tool_call_id)
      )
      const matchingToolCall =
        msg.tool_call_id && assistantMsg
          ? assistantMsg.tool_calls?.find((tc) => tc.id === msg.tool_call_id)
          : undefined

      let assistantParams: Record<string, unknown> = {}
      try {
        if (matchingToolCall?.function.arguments) {
          assistantParams = JSON.parse(matchingToolCall.function.arguments)
        }
      } catch {
        /* keep empty */
      }

      // 数据优先级：toolExecution > matchingToolCall > fallback
      const displayName = toolExecution?.name || matchingToolCall?.function.name || 'unknown'
      const displayParams =
        toolExecution?.params && Object.keys(toolExecution.params).length > 0
          ? toolExecution.params
          : assistantParams
      const displayResult = toolExecution?.result ?? parseToolResult(msg.content)

      return (
        <div key={msg.id}>
          <ToolCallCard
            toolName={displayName}
            params={displayParams}
            result={displayResult}
            toolMessageContent={msg.content}
            status="completed"
          />
        </div>
      )
    }
    return <div key={msg.id}></div>
  }

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-primary)]">
      {/* 对话记录显示区域 */}
      <div className="relative min-h-0 flex-1">
        <div
          className="h-full overflow-y-auto p-4 [overflow-wrap:anywhere]"
          ref={timeline}
          onScroll={(e) => {
            const list = e.currentTarget
            setFollowing(list.scrollHeight - list.clientHeight - list.scrollTop < 36)
          }}
        >
          {!messages.length &&
          !streamingMessage &&
          !currentThought &&
          !isProcessing &&
          !displayNotice ? (
            isVisible !== false && (
              <QuestionSuggestions
                key={currentTask?.id}
                onPick={(text) => {
                  setMessage(text)
                  input.current?.focus()
                }}
              />
            )
          ) : (
            <div className="space-y-2">
              {[...messages].sort((a, b) => a.index - b.index).map((msg) => renderMessage(msg))}

              {/* 未绑定的工具执行记录（按轮次分组显示） */}
              {Array.from(groupExecutionsByRound(getUnboundToolExecutions()).entries()).map(
                ([roundId, execs]) => (
                  <ToolCallGroup key={roundId} executions={execs} roundId={roundId} />
                )
              )}

              {/* 工具调用组与 AI 文本回答之间的视觉分隔 */}
              {getUnboundToolExecutions().length > 0 && streamingMessage && (
                <div className="flex items-center gap-3 my-3 animate-[fadeIn_200ms_ease-out]">
                  <div className="flex-1 h-px bg-[var(--color-border-primary)]" />
                  <span className="text-[13px] text-[var(--color-text-tertiary)] font-medium whitespace-nowrap">
                    回答
                  </span>
                  <div className="flex-1 h-px bg-[var(--color-border-primary)]" />
                </div>
              )}

              {/* 思考过程 */}
              {currentThought && (
                <div className="mb-4 animate-[fadeIn_200ms_ease-out]">
                  <details className="text-[13px] text-[var(--color-text-tertiary)]">
                    <summary className="cursor-pointer hover:text-[var(--color-text-secondary)] transition-colors select-none">
                      思考过程
                    </summary>
                    <p className="can-select mt-1 whitespace-pre-wrap leading-relaxed">
                      {currentThought}
                    </p>
                  </details>
                </div>
              )}

              {/* 加载动画 */}
              {isProcessing &&
                !streamingMessage &&
                !currentThought &&
                !pendingApproval &&
                !retryNotice && (
                  <div className="flex justify-start mb-4 animate-[fadeIn_200ms_ease-out]">
                    <div className="w-full bg-[var(--color-bg-secondary)] rounded-[var(--radius-md)] p-3">
                      <div role="status" className="ai-author">
                        <Icon name="loader-2" size="sm" className="motion-safe:animate-spin" />
                        正在思考…
                      </div>
                    </div>
                  </div>
                )}

              {/* 流式输出 */}
              {streamingMessage && (
                <div className="mb-4">
                  <div className="ai-answer">
                    <div className="ai-author">
                      <Icon name="message-square" size="sm" /> AI 助手
                    </div>
                    <MarkdownRenderer content={streamingMessage} isStreaming={true} />
                    <span className="inline-block w-1 h-4 ml-1 bg-[var(--ash-accent)] animate-pulse"></span>
                  </div>
                </div>
              )}
              {displayNotice && (
                <AiNotice
                  notice={displayNotice}
                  onDismiss={clearNotice}
                  onSettings={onNavigateToSettings}
                />
              )}
            </div>
          )}
        </div>

        {!following && (
          <button
            className="ai-button absolute bottom-2 left-1/2 -translate-x-1/2 shadow-md"
            onClick={() => setFollowing(true)}
          >
            <Icon name="chevron-down" size="sm" />
            最新消息
          </button>
        )}
      </div>
      {/* 工具审批卡片 */}
      {pendingApproval && (
        <ToolApprovalCard
          toolName={pendingApproval.toolName}
          params={pendingApproval.params}
          reason={pendingApproval.reason}
          key={pendingApproval.requestId}
          onApprove={() => void respondToApproval(true)}
          onReject={() => void respondToApproval(false)}
        />
      )}

      {/* 输入框区域 */}
      <div className="shrink-0 bg-[var(--color-bg-secondary)] p-3 border-t border-[var(--color-border-primary)]">
        {retryNotice && (
          <div className="mb-2">
            <AiNotice
              notice={{
                tone: 'retry',
                title: `请求频率受限 · 重试 ${retryNotice.retry}/${retryNotice.maxRetries}`,
                message: retrySeconds > 0 ? `${retrySeconds} 秒后自动重试` : '正在重新请求…'
              }}
            />
          </div>
        )}
        <AiComposer
          input={input}
          value={message}
          onChange={setMessage}
          mode={runMode}
          onMode={setRunMode}
          providers={providers}
          selected={selectedProviderId}
          onProvider={changeSelectedProviderId}
          busy={isProcessing}
          onSend={handleSend}
          onStop={handleStop}
          onSettings={onNavigateToSettings}
        />
      </div>
    </div>
  )
}
