import { type Drawing } from "./drawing.js"

export interface DrawingsResponse {
  readonly layoutId: string
  readonly drawings: readonly Drawing[]
}
