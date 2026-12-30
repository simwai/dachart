// Ordering is by id because it is stable: a row's position never changes
// when another row is created, updated or deleted.
export interface PageRequest {
  readonly cursor: number | undefined
  readonly limit: number
}
