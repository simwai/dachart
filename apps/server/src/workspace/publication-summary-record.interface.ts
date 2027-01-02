import { type ScriptKind } from '@dachart/shared/script-kind.type.js'

/** A publication without its source: the feed/card shape. */
export interface PublicationSummaryRecord {
  readonly id: number
  readonly authorId: number
  readonly authorName: string
  readonly title: string
  readonly description: string
  readonly kind: ScriptKind | undefined
  readonly symbols: readonly string[]
  readonly licenceNote: string
  readonly originalAuthor: string | undefined
  readonly editorsPick: boolean
  readonly boosts: number
  readonly comments: number
  readonly boostedByMe: boolean
  readonly publishedAt: string
  readonly updatedAt: string
}
