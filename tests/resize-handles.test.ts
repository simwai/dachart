import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// The resize handles' dimensions live in the components' scoped CSS;
// there is no layout engine in the test environment, so the rendered
// contract is pinned on the declarations themselves. Simon's ruling:
// the dividers stay slim — a hairline with a discreet grip — while
// the grab area keeps its size through the straddle / full-width
// row, never through a taller bar.

const chartPane = readFileSync(
  new URL('../apps/web/src/components/chart-pane.vue', import.meta.url),
  'utf8',
)
const bottomPanel = readFileSync(
  new URL('../apps/web/src/components/bottom-panel.vue', import.meta.url),
  'utf8',
)

function cssBlock(source: string, selector: string): string {
  const match = new RegExp(`${selector.replace('.', '\\.')} \\{([^}]*)\\}`).exec(source)
  return match?.[1] ?? ''
}

describe('pane resize handle (between the main pane and a sub-pane)', () => {
  it('straddles its seam: an 18px grab box centred by -9px margins adds no stack height', () => {
    const block = cssBlock(chartPane, '.pane-resize-handle')
    expect(block).toContain('height: 18px')
    expect(block).toContain('margin: -9px 0')
    expect(block).toContain('touch-action: none')
  })

  it('paints a hairline and a discreet 24x2 grip', () => {
    expect(cssBlock(chartPane, '.pane-resize-line')).toContain('height: 1px')
    const grip = cssBlock(chartPane, '.pane-resize-grip')
    expect(grip).toContain('width: 24px')
    expect(grip).toContain('height: 2px')
  })
})

describe('bottom panel resize handle', () => {
  it('keeps the header bar at 16px with the same discreet grip', () => {
    expect(cssBlock(bottomPanel, '.panel-resize-handle')).toContain('height: 16px')
    const grip = cssBlock(bottomPanel, '.panel-resize-grip')
    expect(grip).toContain('width: 24px')
    expect(grip).toContain('height: 2px')
  })
})
