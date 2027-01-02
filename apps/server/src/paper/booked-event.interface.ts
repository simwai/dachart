import { type PaperEventView } from '@dachart/shared/paper.js'

export interface BookedEvent {
  readonly type: PaperEventView['type']
  readonly detail: Readonly<Record<string, unknown>>
}
