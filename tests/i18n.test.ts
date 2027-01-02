import { describe, expect, it } from 'vitest'

import { i18n, SUPPORTED_LOCALES } from '../apps/web/src/i18n'

// The parity guard Simon asked for: no shipped locale may silently
// fall back to English because a key exists in one locale only. Every
// message key must exist in every locale with a non-empty value.
function flattenKeys(value: unknown, prefix: string, out: Set<string>): void {
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      flattenKeys(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
    return
  }
  out.add(prefix)
}

function flattenValues(value: unknown, prefix: string, out: Map<string, unknown>): void {
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      flattenValues(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
    return
  }
  out.set(prefix, value)
}

describe('i18n locale parity', () => {
  const en = i18n.global.getLocaleMessage('en')
  const enKeys = new Set<string>()
  flattenKeys(en, '', enKeys)

  it('ships English, German, Spanish and Hindi', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'de', 'es', 'hi'])
    expect(enKeys.size).toBeGreaterThan(0)
  })

  for (const locale of ['de', 'es', 'hi'] as const) {
    it(`has identical key sets in English and ${locale}`, () => {
      const other = i18n.global.getLocaleMessage(locale)
      const otherKeys = new Set<string>()
      flattenKeys(other, '', otherKeys)
      const missingInOther = [...enKeys].filter((key) => !otherKeys.has(key))
      const missingInEn = [...otherKeys].filter((key) => !enKeys.has(key))
      expect(missingInOther).toEqual([])
      expect(missingInEn).toEqual([])
    })
  }

  it('has a non-empty string for every key in every locale', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const values = new Map<string, unknown>()
      flattenValues(i18n.global.getLocaleMessage(locale), '', values)
      for (const [key, value] of values) {
        expect(typeof value, `${locale}:${key}`).toBe('string')
        expect((value as string).trim().length, `${locale}:${key}`).toBeGreaterThan(0)
      }
    }
  })

  it('keeps the same placeholders in every locale', () => {
    const enValues = new Map<string, unknown>()
    flattenValues(en, '', enValues)
    const placeholders = (text: string): string[] =>
      [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
    for (const locale of ['de', 'es', 'hi'] as const) {
      const values = new Map<string, unknown>()
      flattenValues(i18n.global.getLocaleMessage(locale), '', values)
      for (const [key, enValue] of enValues) {
        expect(placeholders(values.get(key) as string), `${locale}:${key}`).toEqual(
          placeholders(enValue as string),
        )
      }
    }
  })
})
