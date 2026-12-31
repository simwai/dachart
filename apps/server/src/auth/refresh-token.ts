import { generateSecretToken, hashSecretToken } from '../secret-token.js'

// Sliding window: every successful refresh issues a fresh token with a
// full TTL, so an active user is never forced to log in again, while a
// session abandoned for the whole window dies on its own.
export const REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60

export function generateRefreshToken(): string {
  return generateSecretToken('')
}

export function hashRefreshToken(token: string): string {
  return hashSecretToken(token)
}
