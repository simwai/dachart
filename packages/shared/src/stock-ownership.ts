import { type InsiderNetSummary } from './insider-net-summary.interface.js'
import { type InsiderTransaction } from './insider-transaction.interface.js'

// The net read covers the trailing six calendar months counted back
// from the retrieval moment: a fixed window, so two views of the
// same symbol a day apart describe the same period rather than
// whichever rows happened to come back.
const NET_WINDOW_MONTHS = 6

/**
 * Count classified insider buys against sales inside the trailing
 * six months and balance their shares. Only rows the source's own
 * text classified as a purchase or a sale enter either figure --
 * option exercises and undescribed rows are activity, not a side --
 * and a row without a share count enters the counts but not the
 * balance. Null when the window holds no classified row at all: the
 * panel then prints no net line instead of a hollow 0 against 0.
 */
export function summariseInsiderNet(
  transactions: readonly InsiderTransaction[],
  nowMs: number,
): InsiderNetSummary | null {
  const windowStart = new Date(nowMs)
  windowStart.setUTCMonth(windowStart.getUTCMonth() - NET_WINDOW_MONTHS)
  const windowStartIso = windowStart.toISOString().slice(0, 10)
  let buyCount = 0
  let sellCount = 0
  let netShares = 0
  for (const transaction of transactions) {
    if (transaction.date < windowStartIso) {
      continue
    }
    if (transaction.kind === 'buy') {
      buyCount += 1
      netShares += transaction.shares ?? 0
    } else if (transaction.kind === 'sell') {
      sellCount += 1
      netShares -= transaction.shares ?? 0
    }
  }
  if (buyCount === 0 && sellCount === 0) {
    return null
  }
  return { buyCount, sellCount, netShares }
}
