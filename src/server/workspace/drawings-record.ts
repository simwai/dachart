import { type Drawing } from "../../shared/drawing.js"

export interface DrawingsRecord {
  readonly layoutId: number
  readonly drawings: readonly Drawing[]
}
