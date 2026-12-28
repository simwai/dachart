// Ordering is by id because it is stable: a row's position never changes
// when another row is created, updated or deleted.
export interface PageRequest {
  readonly cursor: number | undefined
  readonly limit: number
}

export interface Page<T> {
  readonly items: readonly T[]
  readonly nextCursor: number | null
}

/**
 * Cut a page out of `rows`, which were fetched in page order with one row
 * beyond the limit as a probe: the extra row's presence is what makes
 * `nextCursor` non-null, and the cursor is the last id ON the page (taken
 * from the fetched rows, before any row is mapped or filtered away).
 */
export function cutPage<T extends { readonly id: number }>(
  rows: readonly T[],
  limit: number,
): Page<T> {
  const pageRows = rows.slice(0, limit)
  const last = pageRows[pageRows.length - 1]
  return {
    items: pageRows,
    nextCursor: rows.length > limit && last !== undefined ? last.id : null,
  }
}
