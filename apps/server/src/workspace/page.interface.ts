export interface Page<T> {
  readonly items: readonly T[]
  readonly nextCursor: number | null
}
