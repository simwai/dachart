import { type Drawing } from "../../shared/drawing.js"
import { type PublishedPane } from "../../shared/share.js"

export interface ResolvedShare {
  readonly layoutName: string
  readonly publishedAt: string
  readonly panes: readonly PublishedPane[]
  readonly drawings: readonly Drawing[]
}
