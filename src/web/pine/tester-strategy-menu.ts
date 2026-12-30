// The Strategy Tester's heading menu: the heading names the
// strategy whose run the tester shows, and the name itself is the
// switch between the visible strategies on the chart. The name is
// always that menu element — with a lone visible strategy its menu
// holds the one item — so the header never changes shape with the
// strategy count (Simon, 2026-12-30: the name "ist immer noch kein
// Dropdown" was the complaint while it rendered as a plain heading
// for a single strategy). This module only shapes that choice; the
// panel owns the selection and the runs, so picking a name never
// re-runs anything.

export interface TesterStrategyOption {
  readonly key: string
  readonly name: string
}

export interface TesterStrategyMenuItem extends TesterStrategyOption {
  readonly isActive: boolean
}

export interface TesterStrategyMenuModel {
  readonly items: readonly TesterStrategyMenuItem[]
  /** The option the heading names: the stored pick while it still
   * exists on the chart, else the first option. */
  readonly active: TesterStrategyOption | undefined
  /** The name renders as the menu button whenever a strategy is on
   * show at all; only with no strategies does it stay a plain
   * heading (the panel renders its empty state then anyway). */
  readonly showMenu: boolean
}

export function buildTesterStrategyMenu(
  options: readonly TesterStrategyOption[],
  activeKey: string | undefined,
): TesterStrategyMenuModel {
  const active = options.find((option) => option.key === activeKey) ?? options[0]
  return {
    items: options.map((option) => ({
      key: option.key,
      name: option.name,
      isActive: active !== undefined && option.key === active.key,
    })),
    active,
    showMenu: options.length >= 1,
  }
}
