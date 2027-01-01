import { type ScriptAlertConditionView } from './script-alert-condition-view.interface.js'

export interface ScriptAlertConditionsResponse {
  readonly conditions: readonly ScriptAlertConditionView[]
}
