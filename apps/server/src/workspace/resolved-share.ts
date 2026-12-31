import { type Drawing } from "@dachart/shared/drawing.js"
import { type PublishedPane } from "@dachart/shared/share.js"

export interface ResolvedShare {
  readonly layoutName: string
  readonly publishedAt: string
  readonly panes: readonly PublishedPane[]
  readonly drawings: readonly Drawing[]
}
