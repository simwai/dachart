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

import { type TesterStrategyOption } from './tester-strategy-option.interface.js'

import { type TesterStrategyMenuModel } from './tester-strategy-menu-model.interface.js'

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
