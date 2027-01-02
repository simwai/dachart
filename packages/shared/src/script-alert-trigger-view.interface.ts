export interface ScriptAlertTriggerView {
  readonly id: string
  readonly alertId: string
  readonly barTimeMs: number
  readonly title: string
  readonly message: string
  readonly price: number
  readonly triggeredAt: string
}
