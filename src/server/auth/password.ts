// @node-rs/argon2 rather than the native argon2 package: it ships prebuilt
// binaries, so installs need no native toolchain.
import { hash, verify } from "@node-rs/argon2"

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain)
}

export async function verifyPassword(passwordHash: string, plain: string): Promise<boolean> {
  try {
    return await verify(passwordHash, plain)
  } catch {
    // A malformed stored hash is a failed verification, not a server error.
    return false
  }
}
