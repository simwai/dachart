import { type AlertCondition } from "./alert.js"

export interface AlertView {
  readonly id: string
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
}
