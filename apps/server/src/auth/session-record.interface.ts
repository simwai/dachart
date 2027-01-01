import { type AuthRecord } from './auth-record.interface.js'

// The raw refresh token travels beside the wire record so the HTTP layer
// can set it as a cookie; it is never part of the response body.
export interface SessionRecord {
  readonly auth: AuthRecord
  readonly refreshToken: string
}
