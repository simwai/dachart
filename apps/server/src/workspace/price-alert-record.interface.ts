import { type AlertCondition } from '@dachart/shared/alert-condition.type.js'

export interface PriceAlertRecord {
  readonly id: number
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
}
