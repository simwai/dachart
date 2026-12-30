import { type PaperPosition } from "../../shared/paper.js"

export interface BookedPosition extends PaperPosition {
  readonly intentId: string
}
