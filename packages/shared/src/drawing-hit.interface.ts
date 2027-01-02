import { type DrawingPart } from './drawing-part.type.js'

export interface DrawingHit {
  readonly drawingId: string
  readonly part: DrawingPart
}
