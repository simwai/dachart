import { type AlertCondition } from "../../shared/alert.js"

export interface NewAlert {
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
}
