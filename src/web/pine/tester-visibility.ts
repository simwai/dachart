import { resolveSelectedKey } from "./bottom-panel-sections.js"

/**
 * The tester selection as the chart needs it: the strategy keys the
 * bottom panel governs (its tester entries' keys) and the key it
 * resolved as active. The panel owns both — it lists the strategies
 * and resolves the pick — so the chart never re-derives either.
 */
export interface TesterVisibilitySelection {
  readonly strategyKeys: readonly string[]
  readonly activeStrategyKey: string | undefined
}

const NO_HIDDEN_KEYS: ReadonlySet<string> = new Set()

/**
 * The governed strategy keys the chart must blend out. With fewer
 * than two strategies there is no choice to express, so the
 * selection governs nothing and a lone strategy always draws, as it
 * did before the tester had a dropdown. A pick whose strategy left
 * the layout resolves to the first remaining key — the same
 * fallback the panel renders — so hiding never waits on a cleanup
 * pass after a removal.
 */
export function hiddenStrategyKeys(selection: TesterVisibilitySelection): ReadonlySet<string> {
  if (selection.strategyKeys.length < 2) {
    return NO_HIDDEN_KEYS
  }
  const active = resolveSelectedKey(selection.strategyKeys, selection.activeStrategyKey)
  return new Set(selection.strategyKeys.filter((key) => key !== active))
}

/**
 * Only keys inside the governed set can ever be hidden: an
 * indicator's key is never in it, so indicators are unreachable by
 * the tester selection by construction.
 */
export function isStrategyKeyHidden(selection: TesterVisibilitySelection, key: string): boolean {
  return hiddenStrategyKeys(selection).has(key)
}
