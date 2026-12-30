// Every score the tester displays carries an explanation behind its
// info icon. This guard holds the line the locales promise: the set of
// metric labels and the set of explanations stay identical (the one
// exception is fundingIncludedTitle, a tooltip on the funding figure,
// not a score of its own), in both languages.
import { describe, expect, it } from "vitest"

import de from "../apps/web/src/i18n/locales/de/tester.js"
import en from "../apps/web/src/i18n/locales/en/tester.js"

describe("tester metric info coverage", () => {
  for (const [name, locale] of [
    ["en", en],
    ["de", de],
  ] as const) {
    it(`covers every metric label with an explanation (${name})`, () => {
      const labelKeys = Object.keys(locale.metrics).filter((key) => key !== "fundingIncludedTitle")
      const infoKeys = Object.keys(locale.metricInfo).filter(
        (key) => key !== "openLabel" && key !== "close",
      )
      expect(infoKeys.sort()).toEqual(labelKeys.sort())
      for (const key of infoKeys) {
        const text = locale.metricInfo[key as keyof typeof locale.metricInfo]
        expect(typeof text, key).toBe("string")
        expect((text as string).trim().length, key).toBeGreaterThan(0)
      }
      expect(locale.metricInfo.openLabel).toContain("{label}")
      expect(locale.metricInfo.close.trim().length).toBeGreaterThan(0)
    })
  }
})
