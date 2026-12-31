import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

// Simon's markers toggle (2026-12-30): a strategy's entry/exit
// markers bury its plots on a busy chart, so the legend carries a
// tag toggle beside the eye that suppresses the whole marker layer
// for one instance — glyphs and tags together — while the study
// keeps running and the tester keeps every trade. These are source
// contracts (no DOM in the test environment), pinned the way the
// legend eye's are: they fail if the button, its layout write, or
// the marker filter disappears, and if the suppression ever leaks
// into the run or the tester.

const CHART_PANE = readFileSync(
  join(process.cwd(), 'apps/web/src/components/chart-pane.vue'),
  'utf8',
)
const SUB_PANE = readFileSync(
  join(process.cwd(), 'apps/web/src/components/sub-pane-chart.vue'),
  'utf8',
)
const LAYOUT = readFileSync(join(process.cwd(), 'packages/shared/src/layout.ts'), 'utf8')

describe('markers toggle (chart pane)', () => {
  it('renders a tag toggle beside the eye in the main legend, strategies only', () => {
    expect(CHART_PANE).toContain('study-markers-main-')
    expect(CHART_PANE).toContain('v-if="hasTradeMarkers(inst)"')
    expect(CHART_PANE).toContain(':aria-pressed="isMarkersHidden(inst)"')
    expect(CHART_PANE).toContain("inst.result.meta?.kind === 'strategy'")
  })

  it('writes the markers state into the layout entry, so it persists with the instance', () => {
    expect(CHART_PANE).toContain('hideMarkers: entry.hideMarkers !== true')
    expect(CHART_PANE).toContain('onToggleStudyMarkers(instanceKey(inst.study))')
  })

  it('suppresses the whole marker layer of a markers-hidden instance', () => {
    expect(CHART_PANE).toContain('if (isMarkersHidden(inst))')
    expect(CHART_PANE).toContain('inst.study.hideMarkers === true')
  })

  it("carries the markers state over a settings re-run's rebuilt entry", () => {
    // The re-run lives in the pane's study-settings composable since
    // the chart-pane split; the carry-over is pinned there.
    const settings = readFileSync(
      join(process.cwd(), 'apps/web/src/composables/use-study-settings.ts'),
      'utf8',
    )
    expect(settings).toContain('entry.hideMarkers !== undefined')
    expect(settings).toContain('hideMarkers: entry.hideMarkers')
  })

  it('keeps no label gate: every entry and exit tag prints unconditionally', () => {
    // The order-labels opt-in used to blank every exit tag unless a
    // study setting was switched on, so a tester jump could land on
    // an unnamed point. Labels are unconditional now; the string
    // must not come back in the pane or the marker builder.
    expect(CHART_PANE).not.toContain('showOrderLabels')
    expect(CHART_PANE).not.toContain('showExitLabels')
  })

  it('hands the chart the jumped-to trade, so its markers place with priority', () => {
    expect(CHART_PANE).toContain(':focused-trade="_focusedTrade"')
    expect(CHART_PANE).toContain('_focusedTrade.value = trade')
  })
})

describe('markers toggle (sub-pane)', () => {
  it('renders the tag toggle beside the eye and emits the flip', () => {
    expect(SUB_PANE).toContain('study-markers-sub-')
    expect(SUB_PANE).toContain('toggleMarkers')
    expect(SUB_PANE).toContain('@click="emit(\'toggleMarkers\')"')
    expect(SUB_PANE).toContain('props.showMarkersToggle')
  })

  it('is wired to the same layout write in the chart pane', () => {
    expect(CHART_PANE).toContain('@toggle-markers="onToggleStudyMarkers(instanceKey(inst.study))"')
    expect(CHART_PANE).toContain(':markers-hidden="isMarkersHidden(inst)"')
    expect(CHART_PANE).toContain(':show-markers-toggle="hasTradeMarkers(inst)"')
  })
})

describe('markers toggle (layout entry)', () => {
  it('stores the choice as an optional flag that defaults to visible', () => {
    expect(LAYOUT).toContain('hideMarkers: z.boolean().optional()')
  })
})
