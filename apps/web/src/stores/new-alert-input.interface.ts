import { type AlertCondition } from '@dachart/shared/alert-condition.type.js'

export interface NewAlertInput {
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
}
