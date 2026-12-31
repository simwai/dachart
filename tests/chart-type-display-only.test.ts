// The D3 rule, pinned: Heikin Ashi and Renko are display transforms.
// The Pine engine, the tester and the alerts must keep computing on
// raw bars, so the transform modules may only ever be imported by
// the display-series composable the pane renders through. If a future
// change wires a transform into an engine path, this test fails
// before the behaviour can silently change.
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

// The workspace split the old src/ tree into three package roots; the
// walk covers all of them, with relative names keeping their area
// prefix (web/, server/, shared/) so the allowlist below reads the
// same as before the move.
const AREA_ROOTS = [
  { area: "web", root: join(__dirname, "..", "apps", "web", "src") },
  { area: "server", root: join(__dirname, "..", "apps", "server", "src") },
  { area: "shared", root: join(__dirname, "..", "packages", "shared", "src") },
]
const TRANSFORM_MODULES = ["shared/heikin-ashi", "shared/renko"]
const ALLOWED_IMPORTER = join("web", "composables", "use-display-series.ts")

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) {
      files.push(...sourceFiles(path))
    } else if (/\.(ts|vue)$/.test(entry)) {
      files.push(path)
    }
  }
  return files
}

describe("chart-type transforms stay display-only (D3)", () => {
  it("only chart-pane imports the Heikin Ashi / Renko transforms", () => {
    const offenders: string[] = []
    for (const { area, root } of AREA_ROOTS) {
      for (const file of sourceFiles(root)) {
        const relative = join(area, file.slice(root.length + 1))
        if (relative === ALLOWED_IMPORTER) {
          continue
        }
        const text = readFileSync(file, "utf8")
        for (const moduleName of TRANSFORM_MODULES) {
          if (text.includes(moduleName)) {
            offenders.push(`${relative} -> ${moduleName}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it("pane studies read the raw series, not a display series", () => {
    const studies = readFileSync(
      join(__dirname, "..", "apps", "web", "src", "pine", "run-pane-studies.ts"),
      "utf8",
    )
    expect(studies).toContain("market.seriesFor(pane)")
  })
})
