export interface SternLegendEntry {
  /** Locale key under tester.sternInfo.legend. */
  readonly id: string
  /** The symbol itself, rendered with KaTeX next to its definition. */
  readonly tex: string
}
