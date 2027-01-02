import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Item H: in the compact phone header the strategy name collapsed
// to a ~1ch column next to the range selector and wrapped one
// character per line down the panel's edge (Simon's 2026-12-29
// screenshot). The layout contract that prevents it -- the name is
// a single line with an ellipsis on a min-width floor, never
// break-words -- is a source property, so it is pinned here the
// way the resize-handle dimensions are.
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)

describe('tester header name layout (Item H)', () => {
  it('keeps the name on one line with an ellipsis', () => {
    const nameTags = TESTER.match(/<[a-z]+[^>]*data-testid="tester-strategy-name"[^>]*>/g) ?? []
    expect(nameTags.length).toBeGreaterThanOrEqual(2) // plain heading + menu button span
    for (const tag of nameTags) {
      expect(tag).toContain('truncate')
      expect(tag).not.toContain('break-words')
    }
  })

  it("floors the name container's width so it cannot collapse to a character column", () => {
    const wrap = /<div[^>]*data-testid="tester-strategy-name-wrap"[^>]*>/.exec(TESTER)?.[0] ?? ''
    expect(wrap).toContain('min-w-28')
    expect(wrap).toContain('flex-1')
  })

  it("keeps the full name reachable as the element's title", () => {
    const nameTags = TESTER.match(/<[a-z]+[^>]*data-testid="tester-strategy-name"[^>]*>/g) ?? []
    for (const tag of nameTags) {
      expect(tag).toContain(':title="_displayName"')
    }
  })
})

// Kazewawa (r/microsaas, 2027-01-01): a longer range pick left the
// tester silently showing the old run for ~9 s. The contract now:
// the entry carries a loading flag from the in-flight full-history
// load, and the header renders a loading line while it is set.
describe('tester header states an in-flight range load (kazewawa fix, 2027-01-01)', () => {
  const CHART_VIEW = readFileSync(join(process.cwd(), 'apps/web/src/views/chart-view.vue'), 'utf8')
  const BOTTOM_PANEL = readFileSync(
    join(process.cwd(), 'apps/web/src/components/bottom-panel.vue'),
    'utf8',
  )

  it('renders the loading line in the header while the entry loads', () => {
    expect(TESTER).toContain('data-testid="tester-loading"')
    expect(TESTER).toContain("t('tester.loadingHistory')")
    expect(TESTER).toContain('v-if="props.loading"')
  })

  it('threads the flag from the chart view through the bottom panel', () => {
    expect(CHART_VIEW).toContain('loading: _testerLoadingGens.value.has(key)')
    expect(BOTTOM_PANEL).toContain(':loading="_activeTester.loading"')
  })

  it('clears the flag only for the generation that set it', () => {
    expect(CHART_VIEW).toContain('_testerLoadingGens.value.get(key) !== generation')
  })
})
