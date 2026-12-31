import { type TesterStrategyOption } from './tester-strategy-option.js'

export interface TesterStrategyMenuItem extends TesterStrategyOption {
  readonly isActive: boolean
}
