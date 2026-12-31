/**
 * A fixed-window counter for endpoints that must stay cheap to abuse
 * (password-reset requests). In-memory on purpose: the server is a
 * single process, and a limiter that survives restarts belongs in the
 * database, not in a module pretending to be one.
 */
export class FixedWindowRateLimiter {
  private readonly _limit: number
  private readonly _windowSeconds: number
  private readonly _buckets = new Map<string, { count: number; windowStart: number }>()

  constructor(limit: number, windowSeconds: number) {
    this._limit = limit
    this._windowSeconds = windowSeconds
  }

  /** Records one attempt for `key` and reports whether it is within the limit. */
  allow(key: string, nowSeconds: number): boolean {
    const bucket = this._buckets.get(key)
    if (bucket === undefined || nowSeconds - bucket.windowStart >= this._windowSeconds) {
      this._buckets.set(key, { count: 1, windowStart: nowSeconds })
      return true
    }
    bucket.count += 1
    return bucket.count <= this._limit
  }
}
