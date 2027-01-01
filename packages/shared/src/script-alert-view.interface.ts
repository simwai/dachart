export interface ScriptAlertView {
  readonly id: string
  readonly scriptId: string
  readonly scriptName: string
  readonly symbolId: string
  readonly timeframe: string
  readonly conditionTitle: string
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
}
