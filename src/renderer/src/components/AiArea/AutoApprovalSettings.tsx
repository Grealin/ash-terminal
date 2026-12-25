import { useToast } from '@/hooks'
import { AiConfigService } from '@/services'
import { useEffect, useRef, useState } from 'react'
import { AiIconButton } from './AiControls'

export const AutoApprovalSettings: React.FC = () => {
  const [enabled, setEnabled] = useState(false)
  const [allowedTools, setAllowedTools] = useState<string[]>([])
  const [allowedPrefixes, setAllowedPrefixes] = useState<string[]>([])
  const [deniedPrefixes, setDeniedPrefixes] = useState<string[]>([])
  const [availableTools, setAvailableTools] = useState<
    Array<{ name: string; description: string }>
  >([])
  const [selectedTool, setSelectedTool] = useState('')
  const [newAllowedPrefix, setNewAllowedPrefix] = useState('')
  const [newDeniedPrefix, setNewDeniedPrefix] = useState('')
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const toast = useToast()
  const loadingRef = useRef(true)
  const lastSavedRef = useRef('')

  useEffect(() => {
    loadSettings()
  }, [])

  // 实时自动保存 — loadingRef 阻止加载中的误触发，lastSavedRef 防止与配置一致的重复保存
  useEffect(() => {
    if (loadingRef.current) return
    const current = JSON.stringify({ enabled, allowedTools, allowedPrefixes, deniedPrefixes })
    if (current === lastSavedRef.current) return
    handleSave()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, allowedTools, allowedPrefixes, deniedPrefixes])

  const loadSettings = async (): Promise<void> => {
    try {
      const config = await AiConfigService.getAiConfig()
      const autoApproval = config.userSettings.autoApproval
      setEnabled(autoApproval.enabled)
      setAllowedTools(autoApproval.allowedTools)
      setAllowedPrefixes(autoApproval.commandFilter.allowedCommandPrefixes)
      setDeniedPrefixes(autoApproval.commandFilter.deniedCommandPrefixes)

      // 加载可用工具列表
      const tools = await AiConfigService.getAvailableToolsWithInfo()
      setAvailableTools(tools)

      // 记录已加载的基准状态，后续变更时用于去重比对
      lastSavedRef.current = JSON.stringify({
        enabled: autoApproval.enabled,
        allowedTools: autoApproval.allowedTools,
        allowedPrefixes: autoApproval.commandFilter.allowedCommandPrefixes,
        deniedPrefixes: autoApproval.commandFilter.deniedCommandPrefixes
      })
      loadingRef.current = false
      setState('ready')
    } catch {
      setState('error')
    }
  }

  const handleSave = async (): Promise<void> => {
    const current = JSON.stringify({ enabled, allowedTools, allowedPrefixes, deniedPrefixes })
    if (current === lastSavedRef.current) return
    try {
      await AiConfigService.updateAiConfigField('userSettings.autoApproval', {
        enabled,
        allowedTools,
        commandFilter: {
          allowedCommandPrefixes: allowedPrefixes,
          deniedCommandPrefixes: deniedPrefixes
        }
      })
      lastSavedRef.current = current
      toast.simple('已自动保存', { type: 'success', duration: 2000 })
    } catch (error) {
      console.error('Failed to save auto approval settings:', error)
      toast.simple('保存失败', { type: 'error' })
    }
  }

  const addTool = (): void => {
    if (selectedTool && !allowedTools.includes(selectedTool)) {
      setAllowedTools([...allowedTools, selectedTool])
      setSelectedTool('')
    }
  }

  const removeTool = (tool: string): void => {
    setAllowedTools(allowedTools.filter((t) => t !== tool))
  }

  const addAllowedPrefix = (): void => {
    if (newAllowedPrefix.trim() && !allowedPrefixes.includes(newAllowedPrefix.trim())) {
      setAllowedPrefixes([...allowedPrefixes, newAllowedPrefix.trim()])
      setNewAllowedPrefix('')
    }
  }

  const removeAllowedPrefix = (prefix: string): void => {
    setAllowedPrefixes(allowedPrefixes.filter((p) => p !== prefix))
  }

  const addDeniedPrefix = (): void => {
    if (newDeniedPrefix.trim() && !deniedPrefixes.includes(newDeniedPrefix.trim())) {
      setDeniedPrefixes([...deniedPrefixes, newDeniedPrefix.trim()])
      setNewDeniedPrefix('')
    }
  }

  const removeDeniedPrefix = (prefix: string): void => {
    setDeniedPrefixes(deniedPrefixes.filter((p) => p !== prefix))
  }

  if (state !== 'ready')
    return (
      <p role="status">
        {state === 'loading' ? '正在加载规则…' : '规则加载失败，请重新打开此页面。'}
      </p>
    )
  return (
    <div className="ai-form">
      <div className="ai-card space-y-2">
        <label className="flex items-center justify-between font-medium">
          自动批准
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        </label>
        <p className="ai-muted">
          {enabled ? '符合规则的工具可免确认执行。' : '已关闭，每次调用工具都需要确认。'}
          规则修改后自动保存。
        </p>
      </div>
      <RuleEditor
        label="允许的工具"
        value={selectedTool}
        onChange={setSelectedTool}
        onAdd={addTool}
        items={allowedTools}
        onRemove={removeTool}
        options={availableTools}
      />
      <RuleEditor
        label="允许的命令前缀"
        value={newAllowedPrefix}
        onChange={setNewAllowedPrefix}
        onAdd={addAllowedPrefix}
        items={allowedPrefixes}
        onRemove={removeAllowedPrefix}
      />
      <RuleEditor
        label="黑名单关键词"
        placeholder="输入关键词或命令片段"
        description="整条命令中只要包含任一关键词，就需要手动批准。区分大小写，优先于白名单。"
        value={newDeniedPrefix}
        onChange={setNewDeniedPrefix}
        onAdd={addDeniedPrefix}
        items={deniedPrefixes}
        onRemove={removeDeniedPrefix}
      />
    </div>
  )
}

function RuleEditor({
  label,
  placeholder = '输入命令前缀',
  description,
  value,
  onChange,
  onAdd,
  items,
  onRemove,
  options
}: {
  label: string
  placeholder?: string
  description?: string
  value: string
  onChange: (value: string) => void
  onAdd: () => void
  items: string[]
  onRemove: (value: string) => void
  options?: { name: string; description: string }[]
}): React.JSX.Element {
  return (
    <div className="space-y-2">
      <h4 className="font-medium">{label}</h4>
      {description && <p className="ai-muted">{description}</p>}
      <div className="flex items-center gap-2">
        {options ? (
          <select
            className="ai-field min-w-0 flex-1"
            aria-label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="">选择工具</option>
            {options
              .filter((o) => !items.includes(o.name))
              .map((o) => (
                <option key={o.name} title={o.description}>
                  {o.name}
                </option>
              ))}
          </select>
        ) : (
          <input
            className="ai-field min-w-0 flex-1"
            aria-label={label}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) onAdd()
            }}
          />
        )}
        <button
          className="ai-button"
          disabled={!value.trim() || items.includes(value.trim())}
          onClick={onAdd}
        >
          添加
        </button>
      </div>
      {items.map((item) => (
        <div
          key={item}
          className="flex items-center justify-between rounded-md bg-[var(--color-bg-secondary)] pl-2 font-mono text-[12px]"
          title={options?.find((o) => o.name === item)?.description}
        >
          <span className="[overflow-wrap:anywhere]">{item}</span>
          <AiIconButton icon="x" title={`移除 ${item}`} onClick={() => onRemove(item)} />
        </div>
      ))}
    </div>
  )
}
