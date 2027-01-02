export interface UserRecord {
  readonly id: number
  readonly email: string
  readonly isAdmin: boolean
  /** True when the account opted out of Community Best sharing. */
  readonly communityBestOptOut: boolean
}
