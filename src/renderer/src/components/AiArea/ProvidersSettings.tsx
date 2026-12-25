import { AiIconButton, AiEmpty } from './AiControls'
import { ConfirmModal } from '@/components/Modal/GeneralModal'
import { useToast } from '@/hooks'
import { AiConfigService } from '@/services'
import { activeProviderIdAtom } from '@/store/AiConfigAtom'
import type { AiProviderConfig } from '@shared/models'
import { getDefaultStore, useAtom } from 'jotai'
import { useCallback, useEffect, useState } from 'react'

import { v4 as uuidv4 } from 'uuid'

export function ProvidersSettings(): React.JSX.Element {
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [providers, setProviders] = useState<AiProviderConfig[]>([])
  const [activeProviderId, setActiveProviderId] = useAtom(activeProviderIdAtom, {
    store: getDefaultStore()
  })
  const [editingProvider, setEditingProvider] = useState<AiProviderConfig | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingDeleteProvider, setPendingDeleteProvider] = useState<AiProviderConfig | null>(null)
  const toast = useToast()

  const reportError = toast.error
  const loadProviders = useCallback(async (): Promise<void> => {
    try {
      const [providerList, active] = await Promise.all([
        AiConfigService.getProviders(),
        AiConfigService.getActiveProvider()
      ])
      setProviders(providerList)
      setActiveProviderId(active?.id ?? '')
    } catch {
      reportError('加载供应商失败')
    } finally {
      setLoading(false)
    }
  }, [reportError, setActiveProviderId])

  useEffect(() => {
    void loadProviders()
  }, [loadProviders])

  const handleCreateNew = (): void => {
    const newProvider: AiProviderConfig = {
      id: uuidv4(),
      configName: '',
      providerType: 'OpenAI Compatible',
      baseUrl: '',
      apiKey: '',
      model: '',
      streaming: true,
      temperature: 0.7,
      maxContextTokens: 200000,
      toolCallProtocol: 'Native JSON'
    }
    setEditingProvider(newProvider)
    setIsCreating(true)
  }

  const handleEdit = (provider: AiProviderConfig): void => {
    setEditingProvider({ ...provider })
    setIsCreating(false)
  }

  const handleSave = async (): Promise<void> => {
    if (!editingProvider || saving) return
    setSaving(true)

    try {
      if (isCreating) {
        await AiConfigService.addProvider(editingProvider)
        toast.simple('供应商配置已创建', { type: 'info' })
      } else {
        await AiConfigService.updateProvider(editingProvider.id, editingProvider)
        toast.simple('供应商配置已更新', { type: 'info' })
      }
      await loadProviders()
      setEditingProvider(null)
      setIsCreating(false)
    } catch {
      toast.error('无法保存，请检查配置后重试')
    } finally {
      setSaving(false)
    }
  }

  // 触发删除确认
  const handleAskDelete = (provider: AiProviderConfig): void => {
    setPendingDeleteProvider(provider)
    setConfirmOpen(true)
  }

  // 确认删除
  const handleConfirmDelete = async (): Promise<void> => {
    if (!pendingDeleteProvider) return

    try {
      await AiConfigService.removeProvider(pendingDeleteProvider.id)
      await loadProviders()
      toast.simple('供应商配置已删除', { type: 'info' })
    } catch (error) {
      console.error('Failed to delete provider:', error)
      toast.simple('删除失败', { type: 'error' })
    } finally {
      setConfirmOpen(false)
      setPendingDeleteProvider(null)
    }
  }

  const handleSetActive = async (providerId: string): Promise<void> => {
    try {
      await AiConfigService.setActiveProvider(providerId)
      setActiveProviderId(providerId)
    } catch {
      toast.error('切换供应商失败')
    }
  }

  const handleCancel = (): void => {
    setEditingProvider(null)
    setIsCreating(false)
  }

  if (editingProvider)
    return (
      <form
        className="ai-form"
        onSubmit={(e) => {
          e.preventDefault()
          void handleSave()
        }}
      >
        <h3>{isCreating ? '添加供应商' : '编辑供应商'}</h3>
        {(
          [
            ['configName', '配置名称'],
            ['baseUrl', 'API 基础 URL'],
            ['apiKey', 'API 密钥'],
            ['model', '模型名称']
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              className="ai-field"
              type={key === 'apiKey' ? 'password' : 'text'}
              value={editingProvider[key]}
              required={key !== 'apiKey'}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setEditingProvider({ ...editingProvider, [key]: e.target.value })}
            />
          </label>
        ))}
        <label>
          温度（0 – 2）
          <input
            className="ai-field"
            type="number"
            min="0"
            max="2"
            step="any"
            required
            value={
              Number.isNaN(editingProvider.temperature) ? '' : (editingProvider.temperature ?? 0.7)
            }
            onChange={(e) =>
              setEditingProvider({ ...editingProvider, temperature: e.target.valueAsNumber })
            }
          />
        </label>
        <label>
          最大上下文（Token）
          <input
            className="ai-field"
            type="number"
            min="1024"
            required
            value={
              Number.isNaN(editingProvider.maxContextTokens) ? '' : editingProvider.maxContextTokens
            }
            onChange={(e) =>
              setEditingProvider({ ...editingProvider, maxContextTokens: e.target.valueAsNumber })
            }
          />
        </label>
        <label>
          工具调用协议
          <select
            className="ai-field"
            value={editingProvider.toolCallProtocol}
            onChange={(e) =>
              setEditingProvider({
                ...editingProvider,
                toolCallProtocol: e.target.value as 'Native JSON' | 'XML'
              })
            }
          >
            <option>Native JSON</option>
            <option>XML</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={editingProvider.streaming}
            onChange={(e) =>
              setEditingProvider({ ...editingProvider, streaming: e.target.checked })
            }
          />
          流式响应
        </label>
        <div className="ai-actions">
          <button className="ai-button" type="button" onClick={handleCancel} disabled={saving}>
            取消
          </button>
          <button className="ai-button primary" disabled={saving}>
            {saving ? '保存中…' : '保存配置'}
          </button>
        </div>
      </form>
    )
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3>供应商配置</h3>
        <button className="ai-button primary" onClick={handleCreateNew}>
          添加
        </button>
      </div>
      {loading ? (
        <p role="status">正在加载…</p>
      ) : (
        !providers.length && (
          <AiEmpty title="尚未配置供应商" icon="server">
            添加模型和 API 地址后即可开始对话。
          </AiEmpty>
        )
      )}
      {providers.map((provider) => (
        <div key={provider.id} className="ai-card" data-current={provider.id === activeProviderId}>
          <div className="flex items-center gap-2">
            <strong title={provider.configName} className="min-w-0 flex-1 truncate text-base">
              {provider.configName}
            </strong>
            {provider.id === activeProviderId && <span className="ai-badge">使用中</span>}
          </div>
          <p className="ai-muted my-2 font-mono [overflow-wrap:anywhere]">{provider.model}</p>
          <div className="flex flex-wrap items-center gap-1 border-t border-[var(--color-border-primary)] pt-2">
            {provider.id !== activeProviderId ? (
              <button className="ai-button mr-auto" onClick={() => handleSetActive(provider.id)}>
                启用
              </button>
            ) : (
              <span className="ai-muted mr-auto">{provider.toolCallProtocol}</span>
            )}
            <AiIconButton icon="pencil" title="编辑供应商" onClick={() => handleEdit(provider)} />
            <AiIconButton
              icon="trash-2"
              title="删除供应商"
              onClick={() => handleAskDelete(provider)}
            />
          </div>
        </div>
      ))}
      {/* 确认删除对话框 */}
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => {
          setConfirmOpen(false)
          setPendingDeleteProvider(null)
        }}
        onConfirm={handleConfirmDelete}
        title="确认删除"
        message={`确定要删除供应商配置${pendingDeleteProvider ? `「${pendingDeleteProvider.configName}」` : ''}吗？此操作不可撤销。`}
        confirmText="删除"
        cancelText="取消"
      />
    </div>
  )
}
