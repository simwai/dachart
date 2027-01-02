export interface ShareLinkRecord {
  readonly id: number
  readonly layoutId: number
  readonly createdAt: string
  readonly revokedAt: string | null
}
