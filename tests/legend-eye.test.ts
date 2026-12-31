import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

// Simon's eye model (2026-12-30): the legend eye is the one
// visibility control — it hides an instance without removing it,
// and the Strategy Tester follows the eye, never the other way
// round. These are source contracts (no DOM in the test
// environment), pinned the way the tester header's layout contract
// is: they fail if the eye button, its layout write, or the
// drawing filter disappears, and if the retired tester-driven
// blending ever comes back.

const CHART_PANE = readFileSync(
  join(process.cwd(), 'apps/web/src/components/chart-pane.vue'),
  'utf8',
)
const SUB_PANE = readFileSync(
  join(process.cwd(), 'apps/web/src/components/sub-pane-chart.vue'),
  'utf8',
)
const BOTTOM_PANEL = readFileSync(
  join(process.cwd(), 'apps/web/src/components/bottom-panel.vue'),
  'utf8',
)

describe('legend eye (chart pane)', () => {
  it('renders an eye toggle beside settings and remove in the main legend', () => {
    expect(CHART_PANE).toContain('study-visibility-main-')
    expect(CHART_PANE).toContain('PhEyeSlash v-if="isEyeHidden(inst)"')
    expect(CHART_PANE).toContain('PhEye v-else')
    expect(CHART_PANE).toContain(':aria-pressed="isEyeHidden(inst)"')
  })

  it('writes the eye state into the layout entry, so it persists with the instance', () => {
    expect(CHART_PANE).toContain('hidden: entry.hidden !== true')
    expect(CHART_PANE).toContain('onToggleStudyHidden(instanceKey(inst.study))')
  })

  it('mutes the legend row of a hidden instance', () => {
    expect(CHART_PANE).toContain("'opacity-60': isEyeHidden(inst)")
  })

  it('draws only eye-visible instances: series, graphics, sub-panes and markers read the filtered set', () => {
    expect(CHART_PANE).toContain('_instances.value.filter((inst) => !isEyeHidden(inst))')
    expect(CHART_PANE).toContain('inst.study.hidden === true')
  })

  it("carries the eye state over a settings re-run's rebuilt entry", () => {
    // The re-run lives in the pane's study-settings composable since
    // the chart-pane split; the carry-over is pinned there.
    const settings = readFileSync(
      join(process.cwd(), 'apps/web/src/composables/use-study-settings.ts'),
      'utf8',
    )
    expect(settings).toContain('entry.hidden !== undefined ? { hidden: entry.hidden } : {}')
  })

  it('no longer blends strategies out by the tester pick', () => {
    expect(CHART_PANE).not.toContain('testerSelection')
    expect(CHART_PANE).not.toContain('isTesterHidden')
    expect(CHART_PANE).not.toContain('hiddenTester')
  })
})

describe('legend eye (sub-pane)', () => {
  it('renders the eye toggle beside settings and remove and emits the flip', () => {
    expect(SUB_PANE).toContain('study-visibility-sub-')
    expect(SUB_PANE).toContain('toggleHidden')
    expect(SUB_PANE).toContain('@click="emit(\'toggleHidden\')"')
  })

  it('is wired to the same layout write in the chart pane', () => {
    expect(CHART_PANE).toContain('@toggle-hidden="onToggleStudyHidden(instanceKey(inst.study))"')
    expect(CHART_PANE).toContain(':hidden="isEyeHidden(inst)"')
  })
})

describe('tester follows the eye (bottom panel)', () => {
  it('resolves the displayed strategy among the eye-visible candidates', () => {
    expect(BOTTOM_PANEL).toContain('resolveTesterCandidateKey')
    expect(BOTTOM_PANEL).toContain('tester.hidden !== true')
  })

  it('renders an explicit empty state when every strategy is eye-hidden', () => {
    expect(BOTTOM_PANEL).toContain('allTestersEyeHidden')
    expect(BOTTOM_PANEL).toContain('data-testid="tester-all-hidden"')
    expect(BOTTOM_PANEL).toContain("t('tester.allHidden')")
  })

  it('no longer publishes a selection for the chart to blend by', () => {
    expect(BOTTOM_PANEL).not.toContain('testerSelection')
    expect(BOTTOM_PANEL).not.toContain('useTesterSelectionStore')
  })
})
