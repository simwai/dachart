import { err, ok, type Result } from 'super-result'

import type { FundingRatePoint } from '@dachart/shared/api-types.js'

/**
 * Walks an exchange's funding history page by page from sinceMs to
 * untilMs. The exchange caps one answer (pageLimit settlements), so
 * the walk advances its cursor past each page's newest point until
 * the exchange runs dry or the range ends. fetchPage returns one
 * page of settlements with malformed rows already skipped; the walk
 * owns the range filter, the ordering and the cursor.
 *
 * The walk must never hand back a silently truncated series: the
 * tester treats the returned list as the complete history for the
 * range, so a walk stopped by the page budget while settlements
 * remain returns an error instead, and the caller reports funding
 * as unavailable rather than understated.
 */
export async function walkFundingPages(
  fetchPage: (cursor: number) => Promise<Result<readonly FundingRatePoint[], Error>>,
  sinceMs: number,
  untilMs: number,
  pageLimit: number,
  maxPages: number,
): Promise<Result<readonly FundingRatePoint[], Error>> {
  const points: FundingRatePoint[] = []
  let cursor = sinceMs
  let exhausted = false
  for (let page = 0; page < maxPages; page += 1) {
    const fetched = await fetchPage(cursor)
    if (!fetched.ok) {
      return fetched
    }
    const rows = [...fetched.value]
      .filter((row) => row.timeMs >= sinceMs && row.timeMs <= untilMs)
      .sort((a, b) => a.timeMs - b.timeMs)
    if (rows.length === 0) {
      exhausted = true
      break
    }
    for (const row of rows) {
      const last = points[points.length - 1]
      if (last === undefined || row.timeMs > last.timeMs) {
        points.push(row)
      }
    }
    const newest = rows[rows.length - 1] as FundingRatePoint
    if (newest.timeMs >= untilMs || rows.length < pageLimit) {
      exhausted = true
      break
    }
    cursor = newest.timeMs + 1
  }
  if (!exhausted) {
    return err(
      new Error(
        `funding history for this range exceeds the ${maxPages}-page walk budget; refusing a truncated series`,
      ),
    )
  }
  return ok(points)
}
