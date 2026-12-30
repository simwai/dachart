import { type ScriptAlertRecord } from "./script-alert-record.js"

export interface ActiveScriptAlert extends ScriptAlertRecord {
  readonly source: string
}
