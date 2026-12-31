import { generateSecretToken, hashSecretToken } from '../secret-token.js'

// The prefix lets the HTTP layer route a bearer credential to token auth
// without attempting a JWT verify first, and lets a leaked string be
// recognised as a DaChart API token at a glance.
export const API_TOKEN_PREFIX = 'dct_'

export function generateApiToken(): string {
  return generateSecretToken(API_TOKEN_PREFIX)
}

export function hashApiToken(token: string): string {
  return hashSecretToken(token)
}

export function isApiToken(candidate: string): boolean {
  return candidate.startsWith(API_TOKEN_PREFIX)
}
