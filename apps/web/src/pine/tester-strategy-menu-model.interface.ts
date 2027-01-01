import { type TesterStrategyMenuItem } from './tester-strategy-menu-item.interface.js'
import { type TesterStrategyOption } from './tester-strategy-option.interface.js'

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
