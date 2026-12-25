import type { AiConfig } from '@shared/models/Config'

type CommandFilter = AiConfig['userSettings']['autoApproval']['commandFilter']

export function checkCommandApproval(
  command: string,
  filter: CommandFilter
): { needsApproval: boolean; reason?: string } {
  // 兼容旧配置键。黑名单检查整段原文，优先于白名单的前缀匹配。
  for (const keyword of filter.deniedCommandPrefixes) {
    if (keyword.trim() && command.includes(keyword)) {
      return {
        needsApproval: true,
        reason: `命令包含黑名单关键词「${keyword}」，需要手动批准`
      }
    }
  }

  const trimmed = command.trim()
  if (filter.allowedCommandPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
    return { needsApproval: false }
  }

  return { needsApproval: true, reason: `命令 "${command}" 不在白名单中，需要用户批准` }
}
