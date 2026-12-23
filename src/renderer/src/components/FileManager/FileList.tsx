import { Icon } from '@/components/Icon'
import { ConfirmModal, GeneralModal } from '@/components/Modal/GeneralModal'
import { useSSHConnection, useToast } from '@/hooks'
import { useModalUpload } from '@/hooks/ModalOpen'
import { ElectronService, SSHService } from '@/services'
import {
  backupOnManualEditAtom,
  currentSessionIdAtom,
  fileListRefreshPathAtom,
  fileListRefreshTokenAtom,
  uploadTargetDirAtom
} from '@/store'
import { FileInfo } from '@shared/models'
import { getDefaultStore, useAtom, useAtomValue } from 'jotai'
import type { ComponentProps } from 'react'
import { useEffect, useRef, useState } from 'react'
import { twMerge } from 'tailwind-merge'

export const FileListMain: React.FC<ComponentProps<'div'>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <div
      className={twMerge(
        'flex flex-col flex-1 min-h-0 border-b border-r border-[var(--color-border-primary)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export const FileListContent: React.FC = () => {
  const currentSessionId = useAtomValue(currentSessionIdAtom)
  const { isConnected, isDisconnected } = useSSHConnection()
  const [files, setFiles] = useState<FileInfo[]>([])
  const [currentPath, setCurrentPath] = useState('~')
  const [realPath, setRealPath] = useState('~') // 存储真实路径
  const [isEditingPath, setIsEditingPath] = useState(false)
  const [editPath, setEditPath] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(null)
  const [editConfirmOpen, setEditConfirmOpen] = useState(false)
  const [editingLocalPath, setEditingLocalPath] = useState<string | null>(null)
  const [editingRemotePath, setEditingRemotePath] = useState<string | null>(null)
  const [isSyncingBack, setIsSyncingBack] = useState(false)
  const toast = useToast()
  const backupOnManualEdit = useAtomValue(backupOnManualEditAtom, { store: getDefaultStore() })
  const { openModal: openUploadModal } = useModalUpload()
  const [, setUploadTargetDir] = useAtom(uploadTargetDirAtom)
  const [refreshToken] = useAtom(fileListRefreshTokenAtom)
  const [refreshPath] = useAtom(fileListRefreshPathAtom)

  const request = useRef(0)
  // 加载文件列表
  const loadFiles = async (path: string = currentPath): Promise<void> => {
    if (!currentSessionId || !isConnected) {
      setFiles([])
      return
    }

    const version = ++request.current
    setLoading(true)
    setError(null)

    try {
      // 首先获取真实路径
      let actualPath = path
      if (path.includes('~')) {
        const homeResult = await SSHService.executeCommand(currentSessionId, 'echo ~')
        if (homeResult.stdout && !homeResult.stderr) {
          const homePath = homeResult.stdout.trim()
          actualPath = path.replace(/^~/, homePath)
        }
      }

      // 使用 realpath 获取规范化的绝对路径
      const realpathResult = await SSHService.executeCommand(
        currentSessionId,
        `realpath "${actualPath}" 2>/dev/null || echo "${actualPath}"`
      )
      const canonicalPath = realpathResult.stdout ? realpathResult.stdout.trim() : actualPath

      const fileList = await SSHService.getDirectoryFiles(currentSessionId, canonicalPath)
      if (version !== request.current) return
      // 过滤以“.”开头的隐藏文件/目录
      const visibleList = fileList.filter((f) => !f.name.startsWith('.'))
      setFiles(visibleList)
      setCurrentPath(path)
      setRealPath(canonicalPath)
    } catch (err) {
      if (version !== request.current) return
      setError(err instanceof Error ? err.message : 'Failed to load files')
      setFiles([])
    } finally {
      if (version === request.current) setLoading(false)
    }
  }

  // 当会话变化或连接状态变化时重新加载文件
  useEffect(() => {
    if (currentSessionId && isConnected) {
      loadFiles('~')
    } else {
      setFiles([])
      setCurrentPath('~')
      setRealPath('~')
      setError(null)
    }
  }, [currentSessionId, isConnected]) // eslint-disable-line react-hooks/exhaustive-deps

  // 当连接断开时重置状态
  useEffect(() => {
    if (isDisconnected) {
      setFiles([])
      setCurrentPath('~')
      setRealPath('~')
      setError(null)
      setLoading(false)
      // 添加编辑文件状态重置
      setEditingLocalPath(null)
      setEditingRemotePath(null)
      setEditConfirmOpen(false)
      setIsSyncingBack(false)
    }
  }, [isDisconnected])

  // 监听来自其它组件的刷新信号
  useEffect(() => {
    if (!refreshToken) return
    const path = refreshPath || realPath
    loadFiles(path)
  }, [refreshToken]) // eslint-disable-line react-hooks/exhaustive-deps

  // 进入目录
  const handleDirectoryEnter = (dirName: string): void => {
    const newPath = realPath === '/' ? `/${dirName}` : `${realPath}/${dirName}`
    loadFiles(newPath)
  }

  // 下载文件
  const handleDownload = async (file: FileInfo): Promise<void> => {
    if (!currentSessionId) return
    const remotePath = `${realPath === '/' ? '' : realPath}/${file.name}`
    try {
      await SSHService.downloadFile(currentSessionId, remotePath)
      // 全局 Toast 提示下载成功
      toast.show({
        type: 'success',
        title: '下载成功',
        message: `位于系统下载目录文件：${file.name}`,
        position: 'bottom-right',
        size: 'md',
        duration: 6000
      })
    } catch (e) {
      // 全局 Toast 提示下载失败
      const msg = e instanceof Error ? e.message : '下载失败'
      toast.show({
        type: 'error',
        title: '下载失败',
        message: msg,
        position: 'bottom-right',
        size: 'md',
        duration: 6000
      })
    }
  }

  // 编辑文件：下载到 EditCache -> 打开“用此打开” -> 3秒后询问是否完成
  const handleEdit = async (file: FileInfo): Promise<void> => {
    if (!currentSessionId) return
    const remotePath = `${realPath === '/' ? '' : realPath}/${file.name}`
    try {
      const localPath = await SSHService.downloadFileToEditCache(currentSessionId, remotePath)
      setEditingLocalPath(localPath)
      setEditingRemotePath(remotePath)
      // 打开系统“你要如何打开这个文件？”
      await ElectronService.openWithChooser(localPath)
      // 3 秒后弹确认模态
      setTimeout(() => {
        // 若仍处于同一次编辑
        if (editingLocalPath === null || editingLocalPath === localPath) {
          setEditConfirmOpen(true)
        }
      }, 3000)
    } catch (e) {
      const msg = e instanceof Error ? e.message : '编辑准备失败'
      toast.show({
        type: 'error',
        title: '编辑失败',
        message: msg,
        position: 'bottom-right',
        size: 'md',
        duration: 6000
      })
      // 删除本地缓存（如果有）
      if (editingLocalPath) {
        await ElectronService.deleteEditCacheFile(editingLocalPath)
      }
    }
  }

  const cleanupEditCache = async (): Promise<void> => {
    try {
      if (editingLocalPath) {
        await ElectronService.deleteEditCacheFile(editingLocalPath)
      }
    } catch (e) {
      // 仅记录，不打断流程
      console.error('deleteEditCacheFile failed', e)
    }
    setEditingLocalPath(null)
    setEditingRemotePath(null)
  }

  const reopenChooser = async (): Promise<void> => {
    if (editingLocalPath) {
      try {
        await ElectronService.openWithChooser(editingLocalPath)
      } catch (e) {
        const msg = e instanceof Error ? e.message : '无法打开编辑器'
        toast.show({
          type: 'error',
          title: '打开失败',
          message: msg,
          position: 'bottom-right',
          size: 'sm'
        })
      }
    }
  }

  const confirmEditedAndSyncBack = async (): Promise<void> => {
    if (!currentSessionId || !editingLocalPath || !editingRemotePath) return
    setIsSyncingBack(true)
    try {
      // 1) 远程备份
      await SSHService.backupRemoteFile(currentSessionId, editingRemotePath)
      // 2) 上传覆盖
      const remoteDir = editingRemotePath.substring(0, editingRemotePath.lastIndexOf('/')) || '/'
      await SSHService.uploadFile(currentSessionId, editingLocalPath, remoteDir)
      // 3) 清理本地缓存
      await cleanupEditCache()
      setEditConfirmOpen(false)
      // 刷新文件列表
      await loadFiles(realPath)
      toast.show({
        type: 'success',
        title: '同步完成',
        message: backupOnManualEdit ? '修改已上传并完成备份(.old)' : '修改已上传',
        position: 'bottom-right',
        size: 'md'
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : '同步失败'
      toast.show({
        type: 'error',
        title: '同步失败',
        message: msg,
        position: 'bottom-right',
        size: 'md'
      })
    } finally {
      setIsSyncingBack(false)
    }
  }

  // 触发删除确认
  const handleAskDelete = (file: FileInfo): void => {
    const remotePath = `${realPath === '/' ? '' : realPath}/${file.name}`
    setPendingDeletePath(remotePath)
    setConfirmOpen(true)
  }

  // 确认删除
  const handleConfirmDelete = async (): Promise<void> => {
    if (!currentSessionId || !pendingDeletePath) return
    try {
      await SSHService.deleteRemoteFile(currentSessionId, pendingDeletePath)
      setPendingDeletePath(null)
      setConfirmOpen(false)
      // 刷新列表
      loadFiles(realPath)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败')
      setTimeout(() => setError(null), 3000)
    }
  }

  // 返回上级目录
  const handleGoBack = (): void => {
    const parentPath =
      realPath === '/' ? '/' : realPath.substring(0, realPath.lastIndexOf('/')) || '/'
    loadFiles(parentPath)
  }

  // 开始编辑路径
  const handleStartEditPath = (): void => {
    setIsEditingPath(true)
    setEditPath(realPath)
  }

  // 取消编辑路径（延迟执行以避免与按钮点击冲突）
  const handleCancelEditPath = (): void => {
    setTimeout(() => {
      setIsEditingPath(false)
      setEditPath('')
    }, 100)
  }

  // 处理输入框失去焦点
  const handlePathBlur = (): void => {
    // 延迟取消以允许按钮点击事件先执行
    setTimeout(() => {
      if (isEditingPath) {
        handleCancelEditPath()
      }
    }, 150)
  }

  // 确认路径编辑
  const handleConfirmEditPath = (): void => {
    if (editPath.trim() && editPath.trim() !== realPath) {
      loadFiles(editPath.trim())
    }
    setIsEditingPath(false)
    setEditPath('')
  }

  // 处理路径输入键盘事件
  const handlePathKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') {
      handleConfirmEditPath()
    } else if (e.key === 'Escape') {
      handleCancelEditPath()
    }
  }

  // 获取文件图标
  const getFileIcon = (file: FileInfo): React.ReactNode => {
    if (file.type === 'directory') {
      return <Icon name="folder" size="lg" className="text-[var(--ash-accent)]" />
    } else {
      const extension = file.name.split('.').pop()?.toLowerCase()

      if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(extension || '')) {
        return <Icon name="image" size="lg" className="text-green-500" />
      } else if (['txt', 'md', 'log'].includes(extension || '')) {
        return <Icon name="file-text" size="lg" className="text-gray-500" />
      } else {
        return <Icon name="file" size="lg" className="text-[var(--color-text-tertiary)]" />
      }
    }
  }

  // 格式化文件大小
  const formatFileSize = (size: number): string => {
    if (size === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(size) / Math.log(k))
    return `${parseFloat((size / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  if (!currentSessionId || !isConnected) {
    return (
      <div className="flex flex-col h-full p-3 bg-[var(--color-bg-primary)]">
        <div className="flex items-center justify-center h-full text-[var(--color-text-tertiary)]">
          <div className="text-center">
            <Icon name="file" size="xl" className="mx-auto mb-4 opacity-50" />
            <p className="text-sm">
              {!currentSessionId ? '选择 SSH 会话以浏览文件' : '等待 SSH 连接建立...'}
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-primary)]">
      {/* 头部工具栏 */}
      <div className="flex items-center justify-between p-2 border-b border-[var(--color-border-primary)]">
        <div className="flex items-center space-x-2">
          <button
            onClick={handleGoBack}
            disabled={realPath === '/'}
            className="p-1 rounded-[var(--radius-md)] text-[var(--color-text-tertiary)] hover:bg-[var(--color-bg-tertiary)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="返回上级"
          >
            <Icon name="arrow-left" size="sm" />
          </button>
          <button
            onClick={() => {
              setUploadTargetDir(realPath)
              openUploadModal()
            }}
            className="p-1 rounded-[var(--radius-md)] text-[var(--color-text-tertiary)] hover:bg-[var(--color-bg-tertiary)] transition-colors"
            title="上传"
          >
            <Icon name="upload" size="sm" />
          </button>
          <button
            onClick={() => loadFiles(realPath)}
            className="p-1 rounded-[var(--radius-md)] text-[var(--color-text-tertiary)] hover:bg-[var(--color-bg-tertiary)] transition-colors"
            title="刷新"
          >
            <Icon name="refresh-cw" size="sm" />
          </button>
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-xs text-[var(--color-text-tertiary)]">{files.length} 个项目</span>
        </div>
      </div>

      {/* 路径栏 */}
      <div className="px-3 py-2 bg-[var(--color-bg-secondary)] border-b border-[var(--color-border-primary)]">
        {isEditingPath ? (
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={editPath}
              onChange={(e) => setEditPath(e.target.value)}
              onKeyDown={handlePathKeyDown}
              onBlur={handlePathBlur}
              spellCheck={false}
              className="flex-1 text-sm text-[var(--color-text-primary)] bg-[var(--color-bg-primary)] dark:bg-[var(--color-bg-tertiary)] border border-gray-300 dark:border-[var(--color-border-primary)] rounded-[var(--radius-md)] px-2 py-1 font-mono focus:outline-none focus:border-[var(--ash-accent)]"
              autoFocus
            />
            <button
              onMouseDown={handleConfirmEditPath}
              className="p-1 text-green-600 hover:bg-green-100 dark:hover:bg-green-900/20 rounded-[var(--radius-md)] transition-colors"
              title="确认"
            >
              <Icon name="check" size="sm" />
            </button>
            <button
              onMouseDown={handleCancelEditPath}
              className="p-1 text-red-600 hover:bg-red-100 dark:hover:bg-red-900/20 rounded-[var(--radius-md)] transition-colors"
              title="取消"
            >
              <Icon name="x" size="sm" />
            </button>
          </div>
        ) : (
          <div
            className="flex items-center justify-between cursor-pointer hover:bg-gray-100 dark:hover:bg-[var(--color-bg-secondary)] rounded-[var(--radius-md)] px-2 py-1 -mx-2 -my-1 transition-colors"
            onClick={handleStartEditPath}
            title="点击编辑路径"
          >
            <div className="text-sm text-[var(--color-text-secondary)] font-mono truncate">
              {realPath}
            </div>
            <Icon
              name="pencil"
              size="sm"
              className="text-[var(--color-text-tertiary)] flex-shrink-0 ml-2"
            />
          </div>
        )}
      </div>

      {/* 文件列表 */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-24">
            <div className="flex items-center space-x-2 text-[var(--color-text-tertiary)]">
              <Icon name="loader-2" size="xs" className="animate-spin" />
              <span className="text-xs">加载中...</span>
            </div>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-24">
            <div className="text-center text-[var(--color-error)]">
              <Icon name="alert-circle" size="md" className="mx-auto mb-1" />
              <p className="text-xs">{error}</p>
            </div>
          </div>
        ) : files.length === 0 ? (
          <div className="flex items-center justify-center h-24">
            <div className="text-center text-[var(--color-text-tertiary)]">
              <Icon name="file-plus" size="md" className="mx-auto mb-1 opacity-50" />
              <p className="text-xs">目录为空</p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {files.map((file) => (
              <div
                key={file.name}
                className="flex items-center w-full px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-[var(--color-bg-tertiary)] cursor-pointer transition-colors"
                onDoubleClick={() => {
                  if (file.type === 'directory') {
                    handleDirectoryEnter(file.name)
                  }
                }}
              >
                <div className="flex items-center min-w-0 flex-1">
                  <div className="flex-shrink-0 mr-2">{getFileIcon(file)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-[var(--color-text-primary)] truncate">
                      {file.name}
                    </div>
                    <div className="text-[10px] text-[var(--color-text-tertiary)] flex items-center space-x-1 mt-0.5">
                      <span className="truncate max-w-16">{file.permissions}</span>
                      {file.type === 'file' && (
                        <>
                          <span>•</span>
                          <span className="whitespace-nowrap">{formatFileSize(file.size)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-0.5 ml-1">
                  {file.type === 'file' && (
                    <>
                      <button
                        className="p-0.5 rounded-[var(--radius-md)] text-gray-500 hover:bg-gray-100 dark:hover:bg-[var(--color-bg-secondary)] transition-colors"
                        title="下载"
                        onClick={() => handleDownload(file)}
                      >
                        <Icon name="download" size="sm" />
                      </button>
                      <button
                        className="p-0.5 rounded-[var(--radius-md)] text-gray-500 hover:bg-gray-100 dark:hover:bg-[var(--color-bg-secondary)] transition-colors"
                        title="编辑"
                        onClick={() => handleEdit(file)}
                      >
                        <Icon name="pencil" size="sm" />
                      </button>
                      <button
                        className="p-0.5 rounded-[var(--radius-md)] text-[var(--color-error)] hover:bg-red-100 dark:hover:bg-red-900/20 transition-colors"
                        title="删除"
                        onClick={() => handleAskDelete(file)}
                      >
                        <Icon name="trash-2" size="sm" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* 操作提示/错误信息（保留其它操作使用 opMessage/error 的能力；下载提示改为 Toast） */}
      {error && (
        <div className="px-3 py-2 text-xs text-gray-600 dark:text-[var(--color-text-secondary)]">
          <div className="text-[var(--color-error)]">{error}</div>
        </div>
      )}

      {/* 确认删除对话框 */}
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => {
          setConfirmOpen(false)
          setPendingDeletePath(null)
        }}
        onConfirm={handleConfirmDelete}
        title="确认删除"
        message={`确定要删除该文件吗？此操作不可撤销。`}
        confirmText="删除"
        cancelText="取消"
      />

      {/* 编辑完成确认模态 */}
      <GeneralModal
        isOpen={editConfirmOpen}
        onClose={async () => {
          // 取消则清理并关闭
          await cleanupEditCache()
          setEditConfirmOpen(false)
        }}
        title="确认文件是否已修改完成"
        width="md"
        closeOnBackdropClick
      >
        <div className="space-y-4">
          <p className="text-slate-600 dark:text-[var(--color-text-secondary)] leading-relaxed">
            请确认是否已在外部编辑器中完成修改并保存。选择“是”将备份远程原文件并上传修改后的文件；选择“否”将再次进行编辑，保持此对话框不关闭；取消则放弃本次编辑。
          </p>
          <div className="flex justify-end space-x-2">
            <button
              className="px-3 py-1.5 rounded-[var(--radius-md)] bg-gray-100 dark:bg-[var(--color-bg-tertiary)] text-gray-700 dark:text-[var(--color-text-primary)]"
              onClick={async () => {
                // 取消：删除本地缓存并关闭
                await cleanupEditCache()
                setEditConfirmOpen(false)
              }}
            >
              取消
            </button>
            <button
              className="px-3 py-1.5 rounded-[var(--radius-md)] bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300"
              onClick={reopenChooser}
              disabled={!editingLocalPath}
              title="再次选择用哪个程序打开此文件"
            >
              否，继续编辑
            </button>
            <button
              className="px-3 py-1.5 rounded-[var(--radius-md)] bg-[var(--ash-accent)] text-white disabled:opacity-60"
              onClick={confirmEditedAndSyncBack}
              disabled={isSyncingBack || !editingLocalPath || !editingRemotePath}
            >
              {isSyncingBack ? '上传中...' : '是，上传修改'}
            </button>
          </div>
        </div>
      </GeneralModal>

      {/* 全局 Toast 已接管下载提示 */}
    </div>
  )
}
