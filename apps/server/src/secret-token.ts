import { createHash, randomBytes } from 'node:crypto'

// One size for every server-issued secret (refresh, API and share
// tokens): 32 random bytes base64url-encode to 43 characters, enough
// entropy that a token is unguessable and short enough to ride in a
// header or a URL.
const TOKEN_BYTES = 32

export function generateSecretToken(prefix: string): string {
  return prefix + randomBytes(TOKEN_BYTES).toString('base64url')
}

// Only the digest is ever stored: a leaked token table must not hand
// out usable credentials, and the digest is all the lookup needs.
export function hashSecretToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}
