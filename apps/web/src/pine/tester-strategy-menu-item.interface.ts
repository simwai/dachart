import { type TesterStrategyOption } from './tester-strategy-option.interface.js'

export interface TesterStrategyMenuItem extends TesterStrategyOption {
  readonly isActive: boolean
}
