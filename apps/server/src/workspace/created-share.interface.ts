import { type ShareLinkRecord } from './share-link-record.interface.js'

export interface CreatedShare {
  readonly record: ShareLinkRecord
  readonly token: string
}
