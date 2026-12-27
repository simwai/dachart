import { createHash, randomBytes } from "node:crypto"

// Sliding window: every successful refresh issues a fresh token with a
// full TTL, so an active user is never forced to log in again, while a
// session abandoned for the whole window dies on its own.
export const REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60

const TOKEN_BYTES = 32

export function generateRefreshToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url")
}

// Only the digest is stored: a leaked session table must not hand out
// usable credentials, and the digest is all the lookup needs.
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex")
}
