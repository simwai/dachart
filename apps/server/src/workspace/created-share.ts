import { type ShareLinkRecord } from './share-link-record.js'

export interface CreatedShare {
  readonly record: ShareLinkRecord
  readonly token: string
}
