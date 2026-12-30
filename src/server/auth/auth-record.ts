import { type UserRecord } from "./user-record.js"

export interface AuthRecord {
  readonly accessToken: string
  readonly tokenType: "Bearer"
  readonly expiresIn: number
  readonly user: UserRecord
}
