import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

// The picker rows' layout contract, pinned on the component's scoped
// CSS (no layout engine exists in the test environment): a pack
// row's height is determined by its content. The regression this
// guards: the menu is a height-capped scroll column, and a
// shrinkable row whose detail line wraps to two lines was compressed
// back to a shorter box, so the wrapped line painted over the next
// entry's icon and name (seen on staging 2026-12-29: Squeeze
// Momentum → UT Bot, Support Resistance Channels → High Volume
// Boxes, and the strategy entries).

const scriptPicker = readFileSync(
  new URL("../apps/web/src/components/script-picker.vue", import.meta.url),
  "utf8",
)

function cssBlock(selector: string): string {
  const match = new RegExp(`${selector.replace(".", "\\.")} \\{([^}]*)\\}`).exec(scriptPicker)
  return match?.[1] ?? ""
}

describe("script picker row layout", () => {
  it("never lets the scroll column shrink a row below its content", () => {
    expect(cssBlock(".script-picker-row")).toContain("flex: none")
  })

  it("gives no row a fixed height or clipping that could swallow a wrapped line", () => {
    for (const selector of [".script-picker-row", ".script-picker-row--stacked"]) {
      const block = cssBlock(selector)
      expect(block).not.toMatch(/(^|\s)height:/)
      expect(block).not.toContain("overflow: hidden")
    }
  })

  it("keeps the detail line in normal flow, wrapping inside its own row", () => {
    const detail = cssBlock(".script-picker-detail")
    expect(detail).toContain("white-space: normal")
    expect(detail).not.toContain("position:")
    expect(detail).not.toMatch(/(^|\s)height:/)
  })
})
