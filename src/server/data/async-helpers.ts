export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export interface RetryPolicy {
  readonly timeoutMs: number
  readonly maxAttempts: number
  readonly retryDelayMs: number
  // The timeout error names the transport ("ccxt"), while the retry
  // errors name the concrete upstream ("binance"); the Yahoo adapter
  // uses "yahoo" for both.
  readonly timeoutLabel: string
  readonly errorLabel: string
}

// One retry shape for every upstream adapter: bounded attempts under a
// per-call timeout, with a backoff that grows by attempt.
export async function withRetries<T>(operation: () => Promise<T>, policy: RetryPolicy): Promise<T> {
  let lastError: Error = new Error(`${policy.errorLabel} call did not run`)
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    try {
      return await withTimeout(operation(), policy.timeoutMs, policy.timeoutLabel)
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(`${policy.errorLabel} call failed`)
      if (attempt < policy.maxAttempts) {
        await delay(policy.retryDelayMs * attempt)
      }
    }
  }
  throw lastError
}

// The label names the calling adapter so a timeout error says which
// upstream went silent, in the wording the adapters have always used.
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  sourceLabel: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${sourceLabel} call timed out after ${timeoutMs}ms`))
    }, timeoutMs)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}
