// The Strategy Tester's heading menu: the heading names the
// strategy whose run the tester shows, and with several strategies
// on the chart the name itself is the switch between them. This
// module only shapes that choice; the panel owns the selection and
// the runs, so picking a name never re-runs anything.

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
  /** A lone strategy's name carries no choice, so it renders as a
   * plain heading; the menu exists only when there is one. */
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
    showMenu: options.length > 1,
  }
}
