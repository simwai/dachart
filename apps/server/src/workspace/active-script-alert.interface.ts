import { type ScriptAlertRecord } from './script-alert-record.interface.js'

export interface ActiveScriptAlert extends ScriptAlertRecord {
  readonly source: string
}
