import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Regression contracts for three chart-pane bugs Simon caught by
// hand, each verified at the time only by looking at the rendered
// app. The pane is a Vue SFC the node suite cannot mount, so —
// like wfo-panel-mount and the legend-name pins in
// wfo-job-sessions — the contracts are source properties: the
// exact shapes whose removal reintroduces each bug.
const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')

const CHART_PANE = read('apps/web/src/components/chart-pane.vue')
const SUB_PANE = read('apps/web/src/components/sub-pane-chart.vue')

// The strategy that „disappeared" on a tester switch (Simon,
// 2027-01-02, fix b1c6cbd): the main legend list filtered out
// every label-suppressed strategy, and the legend row is the
// study's only handle on the chart — eye, settings and remove
// live on it — so the previously active strategy became
// unreachable and read as deleted. Suppression is supposed to
// take the strategy's VALUES and labels, never its row; the
// sub-pane chrome already behaved that way.
describe('a label-suppressed strategy keeps its legend row (2027-01-02)', () => {
  it('seats every main-pane instance in the legend, with no suppression filter', () => {
    expect(CHART_PANE).toContain(
      'const _legendInstances = computed(() => _mainLegendInstances.value)',
    )
    expect(CHART_PANE).not.toContain('.filter((inst) => !labelsSuppressed(inst))')
    expect(CHART_PANE).toContain('v-for="inst in _legendInstances"')
    expect(CHART_PANE).toContain('data-testid="study-legend-main"')
  })

  it('suppresses the values inside the row instead of the row itself', () => {
    expect(CHART_PANE).toContain('return labelsSuppressed(inst) ? [] : legendValuesOf(inst)')
    expect(CHART_PANE).toContain('v-for="value in mainLegendValuesOf(inst)"')
    expect(CHART_PANE).not.toContain('v-for="value in legendValuesOf(inst)"')
  })

  it('keeps the name and its controls on the suppressed row', () => {
    expect(CHART_PANE).toContain(':data-testid="`study-legend-name-${instanceKey(inst.study)}`"')
    expect(CHART_PANE).toContain(':title="inst.result.meta?.title ?? inst.study.name"')
  })
})

// The legend name cut off after a strategy switch (Simon,
// 2027-01-01/02, fixes 022e519 + 42f8d3e): removing the hard
// 45 % cap (pinned in wfo-job-sessions) was only half the fix —
// at phone width the name plus the five legend icon buttons
// still exceeded the row, so the row wraps and the overflow
// controls drop to a second line instead of anything being
// hidden. The wrap itself was unpinned until now.
describe('legend rows wrap instead of hiding the name (2027-01-02)', () => {
  it('the main-pane legend row wraps', () => {
    expect(CHART_PANE).toContain('class="study-legend-row flex w-full flex-wrap items-center gap-1')
  })

  it('the sub-pane legend wraps the same way', () => {
    expect(SUB_PANE).toContain(
      'class="sub-pane-legend pointer-events-none absolute top-1 z-10 flex flex-wrap',
    )
  })
})

// The settings sheet's two stacked buttons (Simon's screenshot,
// 2027-01-02, fix c2d5b27): „Edit in Pine editor" and „Reset to
// defaults" each sat on their own row, costing a line of inputs
// apiece and reading as unrelated groups. They share one flex
// row now, each taking half the width; the load-last-optimisation
// button below keeps its own row on purpose (its label is long),
// so the pin covers the shared block only.
describe('study settings actions share one row (2027-01-02)', () => {
  const rowStart = CHART_PANE.indexOf('<div class="flex items-stretch gap-2">')
  const rowBlock =
    rowStart === -1 ? '' : CHART_PANE.slice(rowStart, CHART_PANE.indexOf('</div>', rowStart))

  it('places both primary actions inside the one shared row container', () => {
    expect(rowStart).toBeGreaterThan(-1)
    expect(rowBlock).toContain('testid="study-edit-in-editor"')
    expect(rowBlock).toContain('testid="study-settings-reset-defaults"')
  })

  it('gives each action half the row instead of its own stacked line', () => {
    const halves = rowBlock.match(/class="min-w-0 flex-1"/g) ?? []
    expect(halves.length).toBe(2)
    expect(rowBlock).not.toContain('self-start')
  })
})
