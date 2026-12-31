import { describe, expect, it } from "vitest"

import { i18n } from "../apps/web/src/i18n"

// The parity guard Simon asked for: the German UI must never silently
// fall back to English because a key exists in one locale only. Every
// message key must exist in both locales with a non-empty value.
function flattenKeys(value: unknown, prefix: string, out: Set<string>): void {
  if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      flattenKeys(child, prefix === "" ? key : `${prefix}.${key}`, out)
    }
    return
  }
  out.add(prefix)
}

function flattenValues(value: unknown, prefix: string, out: Map<string, unknown>): void {
  if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      flattenValues(child, prefix === "" ? key : `${prefix}.${key}`, out)
    }
    return
  }
  out.set(prefix, value)
}

describe("i18n locale parity", () => {
  const en = i18n.global.getLocaleMessage("en")
  const de = i18n.global.getLocaleMessage("de")

  it("has identical key sets in English and German", () => {
    const enKeys = new Set<string>()
    const deKeys = new Set<string>()
    flattenKeys(en, "", enKeys)
    flattenKeys(de, "", deKeys)
    const missingInDe = [...enKeys].filter((key) => !deKeys.has(key))
    const missingInEn = [...deKeys].filter((key) => !enKeys.has(key))
    expect(missingInDe).toEqual([])
    expect(missingInEn).toEqual([])
    expect(enKeys.size).toBeGreaterThan(0)
  })

  it("has a non-empty string for every key in both locales", () => {
    for (const messages of [en, de]) {
      const values = new Map<string, unknown>()
      flattenValues(messages, "", values)
      for (const [key, value] of values) {
        expect(typeof value, key).toBe("string")
        expect((value as string).trim().length, key).toBeGreaterThan(0)
      }
    }
  })
})
