// Password hashing with Argon2id (SPEC: argon2/bcrypt hashing).
// @node-rs/argon2 ships prebuilt binaries, so no native toolchain is needed.

import { hash, verify } from "@node-rs/argon2";

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain);
}

export async function verifyPassword(passwordHash: string, plain: string): Promise<boolean> {
  try {
    return await verify(passwordHash, plain);
  } catch {
    // A malformed stored hash is a failed verification, not a server error.
    return false;
  }
}
