import { generateSecretToken, hashSecretToken } from '../secret-token.js'

// The prefix marks a URL as a DaChart share link at a glance, in the
// same spirit as the API token prefix: a leaked string is recognisable
// for what it unlocks.
export const SHARE_TOKEN_PREFIX = 'dcs_'

export function generateShareToken(): string {
  return generateSecretToken(SHARE_TOKEN_PREFIX)
}

export function hashShareToken(token: string): string {
  return hashSecretToken(token)
}

export function isShareToken(candidate: string): boolean {
  return candidate.startsWith(SHARE_TOKEN_PREFIX)
}
