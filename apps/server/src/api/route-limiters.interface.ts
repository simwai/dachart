import { type FixedWindowRateLimiter } from '../http/rate-limit.js'

/** The two per-endpoint rate limiters. They are constructed once by
 * the composition root (their windows are process state) and shared
 * through the context; the endpoints that use them decide themselves
 * what a refusal means (a silent drop for password resets, a 429 for
 * roadmap votes), which is why they are not mounter middleware. */
export interface RouteLimiters {
  readonly passwordResetPerIp: FixedWindowRateLimiter
  readonly roadmapVotesPerIp: FixedWindowRateLimiter
}
