import { type AlertCondition } from '@dachart/shared/alert.js'

export interface NewAlertInput {
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
}
