export interface ScriptAlertTriggerRecord {
  readonly id: number
  readonly alertId: number
  readonly barTimeMs: number
  readonly title: string
  readonly message: string
  readonly price: number
  readonly triggeredAt: string
}
