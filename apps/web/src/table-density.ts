// The row density of the app's data tables (the tester's trade and
// split tables, the walk-forward fold table). These tables exist to
// be scanned and compared, so their rows are a density choice rather
// than a fixed spacing: compact (the default) drops the cell padding
// so more rows fit the panel at once, comfortable keeps the roomier
// spacing for reading a handful of rows. Onboarding and first-run
// surfaces never carry this attribute and keep their airy spacing.
import { type TableDensity } from './table-density.type'

export const TABLE_DENSITIES: readonly TableDensity[] = ['comfortable', 'compact']

export const DEFAULT_TABLE_DENSITY: TableDensity = 'compact'

export function isTableDensity(value: unknown): value is TableDensity {
  return value === 'comfortable' || value === 'compact'
}
