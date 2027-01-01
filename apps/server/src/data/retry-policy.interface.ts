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
