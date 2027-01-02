import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The roadmap's MAE/MFE entry (tester-excursions): two more columns
// in the trade list, honestly labelled as candle-derived. The
// derivation itself is unit-tested in trade-excursions.test.ts;
// this file pins the display contract the way the other tester
// layout contracts are pinned — the columns exist, they read the
// shared excursion computation (never a second, divergent one),
// and the candle-derived note travels with them in both locales.
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)
const EN = readFileSync(join(process.cwd(), 'apps/web/src/i18n/locales/en/tester.ts'), 'utf8')
const DE = readFileSync(join(process.cwd(), 'apps/web/src/i18n/locales/de/tester.ts'), 'utf8')

describe('tester MAE/MFE columns', () => {
  it('renders both excursion columns in the trade list header', () => {
    expect(TESTER).toContain("t('tester.trades.mae')")
    expect(TESTER).toContain("t('tester.trades.mfe')")
  })

  it('computes the excursions through the shared helper over the shown trades', () => {
    expect(TESTER).toContain("from '@dachart/shared/trade-excursions.js'")
    expect(TESTER).toContain('computeTradeExcursions(_shownTrades.value, props.candles)')
  })

  it('labels the columns as candle-derived, as a header title and as a note under the table', () => {
    expect(TESTER).toContain(':title="t(\'tester.trades.excursionNote\')"')
    expect(TESTER).toContain("{{ t('tester.trades.excursionNote') }}")
  })

  it('carries the MAE, MFE and note strings in both locales', () => {
    for (const locale of [EN, DE]) {
      expect(locale).toContain("mae: 'MAE'")
      expect(locale).toContain("mfe: 'MFE'")
      expect(locale).toContain('excursionNote:')
    }
  })
})
