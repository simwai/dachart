import { type PaperEventView } from "../../shared/paper.js"

export interface BookedEvent {
  readonly type: PaperEventView["type"]
  readonly detail: Readonly<Record<string, unknown>>
}
