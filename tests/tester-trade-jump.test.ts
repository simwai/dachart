import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Fullscreen placement + clickable tester trades (Simon,
// 2026-12-30): the fullscreen button leaves the chart corner for
// the pane header, beside the screenshot button, and a tester
// trade row click jumps the owning pane's chart to the trade.
// The wiring is a source property of the four components, pinned
// here the way the other layout contracts are.
const CHART_VIEW = readFileSync(join(process.cwd(), 'apps/web/src/views/chart-view.vue'), 'utf8')
const CHART_PANE = readFileSync(
  join(process.cwd(), 'apps/web/src/components/chart-pane.vue'),
  'utf8',
)
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)
const BOTTOM_PANEL = readFileSync(
  join(process.cwd(), 'apps/web/src/components/bottom-panel.vue'),
  'utf8',
)

describe('fullscreen button placement', () => {
  it("is gone from the pane grid's corner in the view", () => {
    expect(CHART_VIEW).not.toContain('testid="chart-fullscreen"')
    expect(CHART_VIEW).not.toContain('_fullscreenButtonRight')
    expect(CHART_VIEW).not.toContain('@axis-width')
  })

  it('sits in the pane header directly after the screenshot button', () => {
    const screenshotAt = CHART_PANE.indexOf('testid="pane-screenshot"')
    const fullscreenAt = CHART_PANE.indexOf('testid="pane-fullscreen"')
    expect(screenshotAt).toBeGreaterThanOrEqual(0)
    expect(fullscreenAt).toBeGreaterThan(screenshotAt)
    expect(CHART_PANE).toContain("emit('toggleFullscreen')")
    expect(CHART_PANE).toContain('props.isFullscreen ? PhArrowsIn : PhArrowsOut')
  })

  it("keeps the view as the toggle's owner and passes the state down", () => {
    expect(CHART_VIEW).toContain(':is-fullscreen="_isChartFullscreen"')
    expect(CHART_VIEW).toContain('@toggle-fullscreen="_toggleChartFullscreen"')
  })
})

describe('clickable tester trades', () => {
  it('makes the trade rows clickable and marks the selected one', () => {
    const rowTag = /<tr[^>]*data-testid="tester-trade-row"[^>]*>/.exec(TESTER)?.[0] ?? ''
    expect(rowTag).toContain('@click="onTradeSelect(trade)"')
    expect(rowTag).toContain('cursor-pointer')
    expect(rowTag).toContain('_selectedTradeKey === tradeRowKey(trade)')
    expect(TESTER).toContain('tradeSelect: [trade: PineTradeView]')
    expect(TESTER).toContain("emit('tradeSelect', trade)")
  })

  it("forwards the pick with the active tester's key", () => {
    expect(BOTTOM_PANEL).toContain(
      `@trade-select="emit('testerTradeSelect', _activeTester.key, $event)"`,
    )
    expect(BOTTOM_PANEL).toContain('testerTradeSelect: [key: string, trade: PineTradeView]')
  })

  it("lands in the view, guarded by the entry's symbol and timeframe", () => {
    expect(CHART_VIEW).toContain('@tester-trade-select="onTesterTradeSelect"')
    expect(CHART_VIEW).toContain('entry.timeframe !== pane.timeframe')
    expect(CHART_VIEW).toContain('entry.symbolId !== pane.symbolId')
    expect(CHART_VIEW).toContain('?.jumpToTrade(trade.entryTimeMs, trade.exitTimeMs)')
  })

  it('exposes the jump on the pane, paging its series before framing', () => {
    expect(CHART_PANE).toContain('jumpToTrade,')
    expect(CHART_PANE).toContain('tradeJumpRange(trade, _raw.value, barMs)')
    expect(CHART_PANE).toContain('market.loadOlderSeries(auth.accessToken, props.pane)')
  })

  it("re-runs the pane's studies when no applied result holds the trade", () => {
    // Paging extends the candles, never the results: without the
    // re-run a full-history trade outside the chart run's coverage
    // lands on bare candles, with no markers to label.
    const jumpBody = CHART_PANE.slice(CHART_PANE.indexOf('async function jumpToTrade'))
    expect(jumpBody).toContain('inst.result.trades.some((t) => t.entryTimeMs === entryTimeMs)')
    expect(jumpBody).toContain('await runPaneStudies(')
    expect(jumpBody.indexOf('await runPaneStudies(')).toBeLessThan(
      jumpBody.indexOf('tradeJumpRange(trade, _raw.value, barMs)'),
    )
  })
})
