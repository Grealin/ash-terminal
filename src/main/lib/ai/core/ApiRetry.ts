import { setTimeout as delay } from 'node:timers/promises'

/** API 限流重试策略。一次请求最多再尝试 5 次，每次间隔 10 秒。 */
export const RATE_LIMIT_RETRY_DELAY_MS = 10_000
export const RATE_LIMIT_MAX_RETRIES = 5

export interface RateLimitRetryOptions {
  maxRetries?: number
  delayMs?: number
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
  onRetry?: (retry: number, maxRetries: number, delayMs: number) => void
}

export function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { status?: unknown; code?: unknown; name?: unknown }
  return (
    candidate.status === 429 ||
    candidate.code === 429 ||
    candidate.code === '429' ||
    candidate.name === 'RateLimitError'
  )
}

/** 仅对明确的 429 限流错误重试，认证、参数、网络和服务端错误直接抛出。 */
export async function retryOnRateLimit<T>(
  operation: () => Promise<T>,
  options: RateLimitRetryOptions = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? RATE_LIMIT_MAX_RETRIES
  const delayMs = options.delayMs ?? RATE_LIMIT_RETRY_DELAY_MS
  let retries = 0

  while (true) {
    try {
      return await operation()
    } catch (error) {
      if (!isRateLimitError(error) || retries >= maxRetries) throw error
      if (options.signal?.aborted) throw error
      retries += 1
      options.onRetry?.(retries, maxRetries, delayMs)
      if (options.sleep) await options.sleep(delayMs)
      else await delay(delayMs, undefined, { signal: options.signal })
      if (options.signal?.aborted) {
        const abortError = new Error('The operation was aborted')
        abortError.name = 'AbortError'
        throw abortError
      }
    }
  }
}
