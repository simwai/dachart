import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import deTester from "../apps/web/src/i18n/locales/de/tester"
import enTester from "../apps/web/src/i18n/locales/en/tester"

// Every tester.wfo.* key the panel and the export reference must
// resolve in both locales: a missing key renders as the raw key in
// the UI, which is exactly the kind of gap that only shows up on a
// phone screenshot after shipping.
function flatten(value: unknown, prefix: string, out: Set<string>): void {
  if (typeof value === "string") {
    out.add(prefix)
    return
  }
  if (value !== null && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      flatten(entry, prefix === "" ? key : `${prefix}.${key}`, out)
    }
  }
}

function usedWfoKeys(): string[] {
  const keys = new Set<string>()
  for (const path of ["apps/web/src/components/wfo-panel.vue", "apps/web/src/pine/wfo-export.ts"]) {
    const raw = readFileSync(path, "utf8")
    // Template-literal keys like `tester.wfo.cadence.${cadence}` are
    // covered by asserting one concrete member of the group; the raw
    // prefix itself is not a leaf key.
    for (const match of raw.matchAll(/tester\.wfo\.([a-zA-Z][a-zA-Z0-9]*)\.\$\{/g)) {
      keys.add(`${match[1] as string}.week`)
      keys.add(`${match[1] as string}.month`)
      keys.add(`${match[1] as string}.quarter`)
    }
    const source = raw.replace(/tester\.wfo\.[a-zA-Z0-9]*\.\$\{[^}]*\}/g, "")
    for (const match of source.matchAll(/tester\.wfo\.([a-zA-Z][a-zA-Z0-9.]*)/g)) {
      keys.add((match[1] as string).replace(/\.$/, ""))
    }
  }
  // Concatenated keys ("tester.wfo.cadence." + value) capture the
  // group prefix; a capture that is a strict prefix of another
  // capture is a group, not a leaf, and its members are asserted.
  return [...keys].filter(
    (key) => ![...keys].some((other) => other !== key && other.startsWith(`${key}.`)),
  )
}

describe("wfo locale coverage", () => {
  it("resolves every referenced key in English and German", () => {
    const en = new Set<string>()
    const de = new Set<string>()
    flatten((enTester as { wfo: unknown }).wfo, "", en)
    flatten((deTester as { wfo: unknown }).wfo, "", de)
    const missing: string[] = []
    for (const key of usedWfoKeys()) {
      if (!en.has(key)) {
        missing.push(`en:${key}`)
      }
      if (!de.has(key)) {
        missing.push(`de:${key}`)
      }
    }
    expect(missing).toEqual([])
  })
})
