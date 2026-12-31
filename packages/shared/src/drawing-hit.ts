import { type DrawingPart } from "./drawing.js"

export interface DrawingHit {
  readonly drawingId: string
  readonly part: DrawingPart
}
