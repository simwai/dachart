import { type PaperPosition } from "@dachart/shared/paper.js"

export interface BookedPosition extends PaperPosition {
  readonly intentId: string
}
