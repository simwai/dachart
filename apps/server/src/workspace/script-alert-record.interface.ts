export interface ScriptAlertRecord {
  readonly id: number
  readonly scriptId: number
  readonly scriptName: string
  readonly symbolId: string
  readonly timeframe: string
  readonly conditionTitle: string
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
  readonly lastEvaluatedBarMs: number | null
}
