// STERN is Simon's own score and exists nowhere else, so its dialog
// must show the full formula, not prose. These guards pin the formula
// listing (apps/web/src/utils/stern/stern-formula.ts) so it cannot silently regress:
// every step must render in KaTeX, carry its defining fragments in
// the defined order, have a legend and zero-rule text in both
// locales, be wired into the tester dialog, and appear verbatim in
// both user guides.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import katex from 'katex'
import { describe, expect, it } from 'vitest'

import guideDe from '../user-guide/user-guide.de.md?raw'
import guideEn from '../user-guide/user-guide.en.md?raw'
import de from '../apps/web/src/i18n/locales/de/tester.js'
import en from '../apps/web/src/i18n/locales/en/tester.js'
import {
  STERN_FORMULA_STEPS,
  STERN_LEGEND_ENTRIES,
  STERN_ZERO_RULE_KEYS,
} from '../apps/web/src/utils/stern/stern-formula.js'

function sourceFile(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')
}

describe('STERN formula listing', () => {
  it('renders every step in KaTeX without an error marker', () => {
    expect(STERN_FORMULA_STEPS.length).toBe(10)
    for (const step of STERN_FORMULA_STEPS) {
      const html = katex.renderToString(step, { displayMode: true, throwOnError: false })
      expect(html, step).toContain('katex')
      expect(html, step).not.toContain('katex-error')
    }
  })

  it('carries the defining fragments in the defined order', () => {
    const [returns, sigma, cagr, drawdown, mddUi, penalty, confidence, raw, factor, stern] =
      STERN_FORMULA_STEPS
    expect(returns).toContain('r_d = \\frac{E_d}{E_{d-1}} - 1')
    expect(sigma).toContain('\\sigma_{\\mathrm{down}}')
    expect(sigma).toContain('\\min(r_d - \\mathrm{MAR},\\, 0)^2')
    expect(sigma).toContain('\\frac{1}{D}')
    expect(sigma).toContain('\\sqrt{365.25}')
    expect(cagr).toContain('\\mathrm{CAGR}')
    expect(cagr).toContain('\\frac{E_D}{E_0}')
    expect(cagr).toContain('^{365.25/D}')
    expect(drawdown).toContain('\\mathrm{DD}_t = \\frac{E_t}')
    expect(drawdown).toContain('\\max_{s \\le t} E_s')
    expect(mddUi).toContain('\\mathrm{MDD} = -\\min_{t} \\mathrm{DD}_t')
    expect(mddUi).toContain('\\mathrm{UI}')
    expect(mddUi).toContain('\\frac{1}{D} \\sum_{t=1}^{D}')
    expect(penalty).toContain('\\frac{\\mathrm{MDD}}{0.10}')
    expect(penalty).toContain('\\lambda \\cdot \\frac{\\mathrm{UI}}{0.04}')
    expect(confidence).toContain('e^{-0.1\\,(D - 20)}')
    expect(raw).toContain('\\mathrm{raw} = \\frac{\\mathrm{CAGR}}{\\sigma_{\\mathrm{down}}}')
    expect(factor).toContain('F = \\min\\left(1,')
    expect(factor).toContain('\\sqrt{\\frac{D}{20}}')
    expect(stern).toContain('\\operatorname{clamp}')
    expect(stern).toContain('20 \\cdot \\log_{10}(\\mathrm{raw} + 1)')
    expect(stern).toContain('0,\\; 100')
    expect(stern).toContain('\\right) \\cdot F')
  })

  it('has legend and zero-rule text for every entry in both locales', () => {
    for (const locale of [en, de]) {
      for (const key of ['formulaTitle', 'legendTitle', 'zeroTitle', 'zeroIntro'] as const) {
        expect(locale.sternInfo[key].trim().length, key).toBeGreaterThan(0)
      }
      for (const entry of STERN_LEGEND_ENTRIES) {
        const text = locale.sternInfo.legend[entry.id as keyof typeof locale.sternInfo.legend]
        expect(typeof text, entry.id).toBe('string')
        expect((text as string).trim().length, entry.id).toBeGreaterThan(0)
        const symbolHtml = katex.renderToString(entry.tex, { throwOnError: false })
        expect(symbolHtml, entry.tex).not.toContain('katex-error')
      }
      for (const key of STERN_ZERO_RULE_KEYS) {
        const text = locale.sternInfo.zero[key as keyof typeof locale.sternInfo.zero]
        expect(typeof text, key).toBe('string')
        expect((text as string).trim().length, key).toBeGreaterThan(0)
      }
    }
  })

  it('is wired into the tester dialog, not just present in a data file', () => {
    const tester = sourceFile('../apps/web/src/components/strategy-tester.vue')
    expect(tester).toContain('SternFormula')
    expect(tester).toContain("formula: 'stern'")
    const component = sourceFile('../apps/web/src/components/stern-formula.vue')
    expect(component).toContain('renderToString')
    expect(component).toContain('data-testid="tester-stern-formula"')
  })

  it('appears verbatim in both user guides', () => {
    for (const guide of [guideEn, guideDe]) {
      expect(guide).toContain('```latex')
      for (const step of STERN_FORMULA_STEPS) {
        expect(guide, step).toContain(step)
      }
    }
  })
})
