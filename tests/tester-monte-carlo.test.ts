import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The roadmap's Monte Carlo entry as a tester surface: the
// simulation itself is unit-tested in monte-carlo.test.ts; this
// file pins the display contract — the section exists in the
// tester, it runs the shared simulation (never a second,
// divergent one), the honesty note and the ruin definition
// travel with it in both locales, and a run is counted.
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)
const FAN = readFileSync(
  join(process.cwd(), 'apps/web/src/components/monte-carlo-fan-chart.vue'),
  'utf8',
)
const EN = readFileSync(join(process.cwd(), 'apps/web/src/i18n/locales/en/tester.ts'), 'utf8')
const DE = readFileSync(join(process.cwd(), 'apps/web/src/i18n/locales/de/tester.ts'), 'utf8')

describe('tester Monte Carlo section', () => {
  it('renders the section with its controls and run button', () => {
    expect(TESTER).toContain('data-testid="tester-monte-carlo"')
    expect(TESTER).toContain('data-testid="tester-mc-run"')
    expect(TESTER).toContain('data-testid="tester-mc-method-permutation"')
    expect(TESTER).toContain('data-testid="tester-mc-method-bootstrap"')
    expect(TESTER).toContain('data-testid="tester-mc-paths"')
    expect(TESTER).toContain('data-testid="tester-mc-ruin-pct"')
  })

  it('runs the shared simulation over a plain fractions snapshot', () => {
    expect(TESTER).toContain("from '@dachart/shared/monte-carlo.js'")
    expect(TESTER).toContain('runMonteCarlo({')
    expect(TESTER).toContain('fractions.push(trade.pnl / equity)')
  })

  it('counts a run through the analytics wrapper', () => {
    expect(TESTER).toContain('trackAnalyticsEvent(ANALYTICS_EVENT.monteCarloRun')
  })

  it('shows the fan chart with the ruin line and the result cells', () => {
    expect(TESTER).toContain('<MonteCarloFanChart')
    expect(TESTER).toContain("testid: 'tester-mc-median'")
    expect(TESTER).toContain("testid: 'tester-mc-ruin'")
    expect(FAN).toContain('data-testid="tester-monte-carlo-fan"')
  })

  it('carries the honesty note and the ruin definition in both locales', () => {
    for (const locale of [EN, DE]) {
      expect(locale).toContain('monteCarlo: {')
      expect(locale).toContain('note:')
      expect(locale).toContain('ruinDefinition:')
      expect(locale).toContain('tooFewTrades:')
    }
  })
})
