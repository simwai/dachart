/**
 * One page of a cursor-paginated list endpoint. `nextCursor` is the opaque
 * cursor for the following page (pass it back as `?cursor=`), or null when
 * this page is the last one.
 */
export interface ListResponse<T> {
  readonly data: readonly T[]
  readonly nextCursor: string | null
}
