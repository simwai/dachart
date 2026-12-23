// Cursor pagination over a per-user resource list, in the server's
// internal (numeric) form. The HTTP boundary renders the cursor as an
// opaque string and the page as the wire envelope (see shared/api-types).
// Ordering is by id, which is stable: a row's position never changes when
// another row is created, updated or deleted.

export interface PageRequest {
  /** Id the previous page ended at; undefined asks for the first page. */
  readonly cursor: number | undefined;
  /** Maximum number of items on the page (already bounded by the caller). */
  readonly limit: number;
}

export interface Page<T> {
  readonly items: readonly T[];
  /** Id the next page continues after; null when this page is the last. */
  readonly nextCursor: number | null;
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
  const pageRows = rows.slice(0, limit);
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows,
    nextCursor: rows.length > limit && last !== undefined ? last.id : null,
  };
}
