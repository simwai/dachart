/**
 * Usage metadata shown under a free-pack entry in the picker. Every
 * field is a fact of the shipped file or of the programme record
 * cited in the comment above the entry: symbols and timeframes stay
 * unset unless the original itself states them, because an invented
 * recommendation would read as advice the author never gave.
 * Parameters are the defaults the file ships with, never a tuned
 * set, and no field carries a performance or quality claim.
 */
export interface PackRecommendation {
  readonly symbols?: string
  readonly timeframes?: string
  readonly parameters?: string
}
