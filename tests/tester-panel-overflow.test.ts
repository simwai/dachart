import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Simon's 2026-12-30 screenshot: on the phone the whole Strategy
// Tester rendered shifted left -- the strategy name clipped to its
// ellipsis at the panel's left edge, the coverage line starting
// off-screen, the metric cards translated with dead space at the
// right. The mechanism: the tester header's rigid min-content
// (icon 16 + name floor 112 + a shrink-0 controls group whose
// range label could not truncate, ~430px in all) exceeded the
// phone panel's inner width (~340-370px), and because the phone
// bottom panel is overflow-y: auto, its x axis computed to auto
// too -- a two-axis scroll container that a sideways pan or a
// focus scroll-into-view could leave with scrollLeft > 0. No
// transform and no persisted geometry were involved (the drag
// machinery writes maxHeight only, the stored selection holds
// keys only). The contract that prevents it -- the header fits by
// truncating its one flexible text, and the sheet can never hold
// a horizontal scroll position -- is a source property, so it is
// pinned here the way the other layout contracts are.
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)
const PANEL = readFileSync(join(process.cwd(), 'apps/web/src/components/bottom-panel.vue'), 'utf8')

function openingTag(source: string, testid: string): string {
  const match = new RegExp(`<[a-z]+[^>]*data-testid="${testid}"[^>]*>`).exec(source)
  return match?.[0] ?? ''
}

describe('tester panel phone overflow (2026-12-30)', () => {
  it('lets the header controls group shrink instead of forcing its full width', () => {
    const controls = openingTag(TESTER, 'tester-header-controls')
    expect(controls).toContain('min-w-0')
    expect(controls).not.toContain('shrink-0')
  })

  it("truncates the range label, the header's one flexible text", () => {
    const label = openingTag(TESTER, 'tester-range-label')
    expect(label).toContain('truncate')
    expect(label).toContain('min-w-0')
    expect(openingTag(TESTER, 'tester-range-control')).toContain('min-w-0')
    const button = openingTag(TESTER, 'tester-range-button')
    expect(button).toContain('min-w-0')
    expect(button).toContain('max-w-full')
  })

  it("keeps the header's icon buttons at full size while the label absorbs the squeeze", () => {
    expect(openingTag(TESTER, 'tester-properties-button')).toContain('shrink-0')
    expect(openingTag(TESTER, 'tester-export-button').length).toBeGreaterThan(0)
    // The export control's wrapper span is the flex item that must
    // not shrink; it is the span directly before the export button.
    const exportSpan = /<span[^>]*@keydown\.escape="_exportMenuOpen = false"[^>]*>/.exec(
      TESTER,
    )?.[0]
    expect(exportSpan ?? '').toContain('shrink-0')
  })

  it("clips the phone bottom panel's x axis so no horizontal scroll state can persist", () => {
    const mediaAt = PANEL.indexOf('@media (max-width: 768px)')
    expect(mediaAt).toBeGreaterThan(-1)
    const phoneCss = PANEL.slice(mediaAt)
    const rule = /\.bottom-panel\s*\{([^}]*)\}/.exec(phoneCss)?.[1] ?? ''
    expect(rule).toContain('overflow-y: auto')
    expect(rule).toContain('overflow-x: clip')
  })
})
