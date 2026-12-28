import { SignJWT, jwtVerify } from "jose"
import { err, from, ok, type Result } from "super-result"

export const ACCESS_TOKEN_TTL_SECONDS = 900

const ALGORITHM = "HS256"

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

export async function issueAccessToken(secret: string, userId: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey(secret))
}

export async function verifyAccessToken(
  secret: string,
  token: string,
): Promise<Result<number, Error>> {
  const verified = await from(() =>
    jwtVerify(token, secretKey(secret), { algorithms: [ALGORITHM] }),
  )
  if (!verified.ok) {
    return verified
  }
  const userId = Number(verified.value.payload.sub)
  if (!Number.isInteger(userId) || userId < 1) {
    return err(new Error("token subject is not a user id"))
  }
  return ok(userId)
}
