import { err, from, type Result } from "super-result"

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
// per-call timeout, with a backoff that grows by attempt. An attempt
// fails by returning an Err or by the timeout winning the race; after
// the last attempt the most recent failure is the result.
export async function withRetries<T, E>(
  operation: () => Promise<Result<T, E>>,
  policy: RetryPolicy,
): Promise<Result<T, E | Error>> {
  let lastError: E | Error = new Error(`${policy.errorLabel} call did not run`)
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    const attempted = await withTimeout(operation(), policy.timeoutMs, policy.timeoutLabel)
    if (!attempted.ok) {
      lastError = attempted.error
    } else {
      const outcome = attempted.value
      if (outcome.ok) {
        return outcome
      }
      lastError = outcome.error
    }
    if (attempt < policy.maxAttempts) {
      await delay(policy.retryDelayMs * attempt)
    }
  }
  return err(lastError)
}

// The label names the calling adapter so a timeout error says which
// upstream went silent, in the wording the adapters have always used.
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  sourceLabel: string,
): Promise<Result<T, Error>> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<Result<T, Error>>((resolve) => {
    timer = setTimeout(() => {
      resolve(err(new Error(`${sourceLabel} call timed out after ${timeoutMs}ms`)))
    }, timeoutMs)
  })
  try {
    return await Promise.race([from(promise), timeout])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}
