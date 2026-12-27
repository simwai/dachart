import { createHash, randomBytes } from "node:crypto"

// The prefix lets the HTTP layer route a bearer credential to token auth
// without attempting a JWT verify first, and lets a leaked string be
// recognised as a DaChart API token at a glance.
export const API_TOKEN_PREFIX = "dct_"

const TOKEN_BYTES = 32

export function generateApiToken(): string {
  return API_TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString("base64url")
}

// Only the digest is stored: a leaked token table must not hand out
// usable credentials, and the digest is all the lookup needs.
export function hashApiToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex")
}

export function isApiToken(candidate: string): boolean {
  return candidate.startsWith(API_TOKEN_PREFIX)
}
