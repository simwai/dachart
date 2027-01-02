import { type ScriptKind } from './script-kind.type.js'

/**
 * A published script as the library surfaces it: everything a card
 * shows, never the source. Boost and comment counts are derived from
 * their rows at read time, so what the card states is always the
 * current count, never a cached figure that can drift.
 */
export interface PublicationSummaryView {
  readonly id: string
  readonly authorId: string
  readonly authorName: string
  readonly title: string
  readonly description: string
  readonly kind?: ScriptKind | undefined
  /** Symbols the author tagged the script with; following one of them
   * is what surfaces the script in a reader's Following feed. */
  readonly symbols: readonly string[]
  /** The licence the source is published under, as the author stated
   * it at publish time (v1 publishes open-source only). */
  readonly licenceNote: string
  /** The original author of a port, credited separately from the
   * publishing account; absent for original work. */
  readonly originalAuthor?: string | undefined
  readonly editorsPick: boolean
  readonly boosts: number
  readonly comments: number
  /** Whether the caller has boosted this publication; always false
   * for a signed-out caller. */
  readonly boostedByMe: boolean
  readonly publishedAt: string
  readonly updatedAt: string
}
