import { type ScriptKind } from '@dachart/shared/script-kind.type.js'
import { type PublicationVersionRecord } from './publication-version-record.interface.js'

/** A publication as the service layer carries it: the summary fields
 * plus the source and the update history the detail page renders. */
export interface PublicationRecord {
  readonly id: number
  readonly authorId: number
  readonly authorName: string
  readonly scriptId: number
  readonly title: string
  readonly description: string
  readonly kind: ScriptKind | undefined
  readonly source: string
  readonly symbols: readonly string[]
  readonly licenceNote: string
  readonly originalAuthor: string | undefined
  readonly editorsPick: boolean
  readonly boosts: number
  readonly comments: number
  readonly views: number
  readonly boostedByMe: boolean
  readonly versions: readonly PublicationVersionRecord[]
  readonly publishedAt: string
  readonly updatedAt: string
}
