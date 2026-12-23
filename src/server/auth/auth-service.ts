// Registration, login, and identity lookup.
// Validation happens at this boundary; every failure is an HttpProblem that
// the API layer renders as RFC 7807 problem+json.
// Ids are numeric inside the server; the HTTP boundary renders them as
// opaque strings on the wire (see shared/api-types).

import { eq } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import { epochSecondsNow, type Database } from "../db/client.js";
import { user } from "../db/schema.js";
import { HttpProblem } from "../errors.js";
import { hashPassword, verifyPassword } from "./password.js";
import { ACCESS_TOKEN_TTL_SECONDS, issueAccessToken } from "./token.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 200;

/** An account as the service returns it (wire view: UserView). */
export interface UserRecord {
  readonly id: number;
  readonly email: string;
}

/** A login/registration result as the service returns it (wire view: AuthResponse). */
export interface AuthRecord {
  readonly accessToken: string;
  readonly tokenType: "Bearer";
  /** Access-token lifetime in seconds. */
  readonly expiresIn: number;
  readonly user: UserRecord;
}

function validateCredentials(email: string, password: string): HttpProblem | undefined {
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return new HttpProblem(400, "Invalid Email", "The email address is not well-formed.");
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return new HttpProblem(
      400,
      "Invalid Password",
      `The password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    );
  }
  return undefined;
}

function toUserRecord(row: { id: number; email: string }): UserRecord {
  return { id: row.id, email: row.email };
}

async function respondWithToken(
  jwtSecret: string,
  row: { id: number; email: string },
): Promise<AuthRecord> {
  const accessToken = await issueAccessToken(jwtSecret, row.id);
  return {
    accessToken,
    tokenType: "Bearer",
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    user: toUserRecord(row),
  };
}

export class AuthService {
  private readonly _db: Database;
  private readonly _jwtSecret: string;

  constructor(db: Database, jwtSecret: string) {
    this._db = db;
    this._jwtSecret = jwtSecret;
  }

  async register(email: string, password: string): Promise<Result<AuthRecord, HttpProblem>> {
    const invalid = validateCredentials(email, password);
    if (invalid) {
      return err(invalid);
    }
    const existing = await this._db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    if (existing.length > 0) {
      return err(
        new HttpProblem(409, "Email Already Registered", "An account with this email exists."),
      );
    }
    const passwordHash = await hashPassword(password);
    const now = epochSecondsNow();
    const inserted = await this._db
      .insert(user)
      .values({ email, passwordHash, createdAt: now, updatedAt: now })
      .returning({ id: user.id, email: user.email });
    const row = inserted[0];
    if (!row) {
      return err(new HttpProblem(500, "Registration Failed", "The account could not be created."));
    }
    return ok(await respondWithToken(this._jwtSecret, row));
  }

  async login(email: string, password: string): Promise<Result<AuthRecord, HttpProblem>> {
    const invalid = validateCredentials(email, password);
    if (invalid) {
      return err(invalid);
    }
    const rows = await this._db
      .select({ id: user.id, email: user.email, passwordHash: user.passwordHash })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    const row = rows[0];
    // One message for unknown email and wrong password: no account oracle.
    if (!row || !(await verifyPassword(row.passwordHash, password))) {
      return err(new HttpProblem(401, "Invalid Credentials", "Email or password is incorrect."));
    }
    return ok(await respondWithToken(this._jwtSecret, row));
  }

  async me(userId: number): Promise<Result<UserRecord, HttpProblem>> {
    const rows = await this._db
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return err(new HttpProblem(401, "Unknown User", "The token's account no longer exists."));
    }
    return ok(toUserRecord(row));
  }
}
