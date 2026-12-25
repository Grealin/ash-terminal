import { useEffect, useState } from 'react'
import { AiConfigService } from '@/services'
import { useToast } from '@/hooks'
import { ProvidersSettings } from './ProvidersSettings'
import { AutoApprovalSettings } from './AutoApprovalSettings'

const tabs = { providers: '供应商', autoApproval: '自动批准', prompt: '提示词' }
type SettingsTab = keyof typeof tabs
export function AiSettingsView(): React.JSX.Element {
  const [active, setActive] = useState<SettingsTab>('providers')
  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="ai-segments m-3" role="group" aria-label="AI 设置分类">
        {(Object.keys(tabs) as SettingsTab[]).map((key) => (
          <button key={key} aria-pressed={active === key} onClick={() => setActive(key)}>
            {tabs[key]}
          </button>
        ))}
      </div>
      <div key={active} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {active === 'providers' ? (
          <ProvidersSettings />
        ) : active === 'autoApproval' ? (
          <AutoApprovalSettings />
        ) : (
          <PromptSettings />
        )}
      </div>
    </div>
  )
}

const PromptSettings: React.FC = () => {
  const [userExtraPrompt, setUserExtraPrompt] = useState('')
  const toast = useToast()
  const [saved, setSaved] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const reportError = toast.error
  useEffect(() => {
    let cancelled = false
    void AiConfigService.getAiConfig()
      .then((config) => {
        if (cancelled) return
        setUserExtraPrompt(config.userSettings.userExtraPrompt ?? '')
        setSaved(config.userSettings.userExtraPrompt ?? '')
      })
      .catch(() => {
        if (!cancelled) reportError('提示词加载失败，请重新打开设置')
      })
    return () => {
      cancelled = true
    }
  }, [reportError])

  const handleSave = async (): Promise<void> => {
    try {
      setSaving(true)
      await AiConfigService.updateAiConfigField('userSettings.userExtraPrompt', userExtraPrompt)
      setSaved(userExtraPrompt)
      toast.simple('提示词设置已保存', { type: 'info' })
    } catch (error) {
      console.error('Failed to save prompt settings:', error)
      toast.simple('保存失败', { type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ai-form">
      <h3>自定义提示词</h3>
      <p className="ai-muted">
        以下内容会追加到系统提示词中。可以填写偏好的语言、回复格式或工作习惯。
      </p>
      <textarea
        aria-label="自定义提示词"
        className="ai-field min-h-48 resize-y"
        placeholder="例如：请用中文回答，先给出结论。"
        disabled={saved === null}
        value={userExtraPrompt}
        onChange={(e) => setUserExtraPrompt(e.target.value)}
        rows={10}
      />
      <div className="flex items-center justify-between">
        <span className="ai-muted">{userExtraPrompt.length} 字</span>
        <button
          className="ai-button primary"
          onClick={handleSave}
          disabled={saved === null || saved === userExtraPrompt || saving}
        >
          {saving ? '保存中…' : '保存提示词'}
        </button>
      </div>
    </div>
  )
}
