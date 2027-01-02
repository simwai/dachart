// The STERN definition as LaTeX, shown verbatim in the tester's STERN
// info dialog (rendered with KaTeX) and in the user guide. STERN is
// Simon's own score and exists nowhere else, so this listing is the
// public definition: it mirrors computeSternScoreByWindow in
// packages/shared/src/strategy-metrics-helpers.ts step for step —
// the window basis that has been DaChart's standard since
// 2027-01-02, reading the run's daily equity path over its
// evaluation window — and the test in tests/stern-formula.test.ts
// pins the defining fragments so the dialog cannot silently fall
// back to prose. The strings are language-neutral math; every word
// around them lives in the locales under tester.sternInfo.

import { type SternLegendEntry } from './stern-legend-entry.interface'

export const STERN_FORMULA_STEPS: readonly string[] = [
  String.raw`r_d = \frac{E_d}{E_{d-1}} - 1`,
  String.raw`\sigma_{\mathrm{down}} = \sqrt{\frac{1}{D}\sum_{d=1}^{D} \min(r_d - \mathrm{MAR},\, 0)^2} \cdot \sqrt{365.25}`,
  String.raw`\mathrm{CAGR} = \left( \frac{E_D}{E_0} \right)^{365.25/D} - 1`,
  String.raw`\mathrm{DD}_t = \frac{E_t}{\max_{s \le t} E_s} - 1`,
  String.raw`\mathrm{MDD} = -\min_{t} \mathrm{DD}_t, \qquad \mathrm{UI} = \sqrt{\frac{1}{D} \sum_{t=1}^{D} \mathrm{DD}_t^{2}}`,
  String.raw`P = 1 + \frac{\mathrm{MDD}}{0.10} + \lambda \cdot \frac{\mathrm{UI}}{0.04}`,
  String.raw`C = \frac{1}{1 + e^{-0.1\,(D - 20)}}`,
  String.raw`\mathrm{raw} = \frac{\mathrm{CAGR}}{\sigma_{\mathrm{down}}} \cdot \frac{1}{P} \cdot C`,
  String.raw`F = \min\left(1,\; \sqrt{\frac{D}{20}}\right)`,
  String.raw`\mathrm{STERN} = \operatorname{clamp}\left( 20 \cdot \log_{10}(\mathrm{raw} + 1),\; 0,\; 100 \right) \cdot F`,
]

export const STERN_LEGEND_ENTRIES: readonly SternLegendEntry[] = [
  { id: 'days', tex: String.raw`D` },
  { id: 'equity', tex: String.raw`E_d` },
  { id: 'r', tex: String.raw`r_d` },
  { id: 'mar', tex: String.raw`\mathrm{MAR} = 0` },
  { id: 'sigmaDown', tex: String.raw`\sigma_{\mathrm{down}}` },
  { id: 'cagr', tex: String.raw`\mathrm{CAGR}` },
  { id: 'dd', tex: String.raw`\mathrm{DD}_t` },
  { id: 'mdd', tex: String.raw`\mathrm{MDD}` },
  { id: 'ui', tex: String.raw`\mathrm{UI}` },
  { id: 'penalty', tex: String.raw`P` },
  { id: 'lambda', tex: String.raw`\lambda = 1.0` },
  { id: 'mddRef', tex: String.raw`\mathrm{mdd}_{\mathrm{ref}} = 0.10` },
  { id: 'uiRef', tex: String.raw`\mathrm{ui}_{\mathrm{ref}} = 0.04` },
  { id: 'confidence', tex: String.raw`C` },
  { id: 'raw', tex: String.raw`\mathrm{raw}` },
  { id: 'periods', tex: String.raw`365.25` },
  { id: 'factor', tex: String.raw`F` },
]

/** Locale keys under tester.sternInfo.zero, in display order. */
export const STERN_ZERO_RULE_KEYS: readonly string[] = [
  'window',
  'growth',
  'downside',
  'ruin',
  'finite',
]
