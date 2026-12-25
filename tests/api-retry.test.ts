import assert from 'node:assert/strict'
import test from 'node:test'
import { isRateLimitError, retryOnRateLimit } from '../src/main/lib/ai/core/ApiRetry'

test('关闭时立即清除实际的限流等待定时器', { timeout: 1000 }, async () => {
  const controller = new AbortController()
  await assert.rejects(
    retryOnRateLimit(
      async () => {
        throw { status: 429 }
      },
      {
        signal: controller.signal,
        onRetry: () => queueMicrotask(() => controller.abort())
      }
    ),
    { name: 'AbortError' }
  )
})

test('429 默认最多重试五次，并在每次重试前等待十秒', async () => {
  let calls = 0
  const delays: number[] = []
  const notices: Array<[number, number, number]> = []
  const result = await retryOnRateLimit(
    async () => {
      calls += 1
      if (calls <= 5) throw { status: 429 }
      return 'ok'
    },
    {
      sleep: async (ms) => delays.push(ms),
      onRetry: (retry, maxRetries, delayMs) => notices.push([retry, maxRetries, delayMs])
    }
  )

  assert.equal(result, 'ok')
  assert.equal(calls, 6)
  assert.deepEqual(delays, [10_000, 10_000, 10_000, 10_000, 10_000])
  assert.deepEqual(notices, [
    [1, 5, 10_000],
    [2, 5, 10_000],
    [3, 5, 10_000],
    [4, 5, 10_000],
    [5, 5, 10_000]
  ])
})

test('第六次仍为429时停止，非429错误不重试', async () => {
  let calls = 0
  await assert.rejects(
    retryOnRateLimit(
      async () => {
        calls += 1
        throw { status: 429, message: 'rate limit' }
      },
      { sleep: async () => undefined }
    ),
    (error: unknown) => isRateLimitError(error)
  )
  assert.equal(calls, 6)

  calls = 0
  await assert.rejects(
    retryOnRateLimit(
      async () => {
        calls += 1
        throw { status: 500 }
      },
      { sleep: async () => undefined }
    )
  )
  assert.equal(calls, 1)

  calls = 0
  await assert.rejects(
    retryOnRateLimit(
      async () => {
        calls += 1
        throw { status: 500, message: 'rate limit backend failure' }
      },
      { sleep: async () => undefined }
    )
  )
  assert.equal(calls, 1)
})

test('等待重试期间被取消时不再发起下一次请求', async () => {
  const controller = new AbortController()
  let calls = 0
  await assert.rejects(
    retryOnRateLimit(
      async () => {
        calls += 1
        throw { status: 429 }
      },
      {
        signal: controller.signal,
        sleep: async () => {
          controller.abort()
        }
      }
    ),
    (error: unknown) => error instanceof Error && error.name === 'AbortError'
  )
  assert.equal(calls, 1)
})
