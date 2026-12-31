import { type Drawing } from "@dachart/shared/drawing.js"

export interface DrawingsRecord {
  readonly layoutId: number
  readonly drawings: readonly Drawing[]
}
