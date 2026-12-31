/**
 * The minimal public author profile: a name, the account's age, and
 * the two aggregates a reader judges a track record by — how much
 * they have published and how many boosts that work received. There
 * is deliberately no follower count: DaChart has no author following.
 */
export interface AuthorProfileView {
  readonly id: string
  readonly name: string
  readonly memberSince: string
  readonly scriptCount: number
  readonly totalBoosts: number
}
