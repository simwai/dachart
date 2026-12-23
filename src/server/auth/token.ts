// JWT access tokens: short-lived, HS256, signed with the env-provided secret
// (SPEC: JWT login, short-lived access token).

import { SignJWT, jwtVerify } from "jose";
import { err, ok, type Result } from "super-result";

export const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes

const ALGORITHM = "HS256";

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function issueAccessToken(secret: string, userId: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey(secret));
}

/** Verify a bearer token and return the user id it was issued to. */
export async function verifyAccessToken(
  secret: string,
  token: string,
): Promise<Result<number, Error>> {
  try {
    const { payload } = await jwtVerify(token, secretKey(secret), {
      algorithms: [ALGORITHM],
    });
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId < 1) {
      return err(new Error("token subject is not a user id"));
    }
    return ok(userId);
  } catch (error) {
    return err(error instanceof Error ? error : new Error("token verification failed"));
  }
}
