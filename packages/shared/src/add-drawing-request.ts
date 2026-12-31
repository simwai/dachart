import { type Drawing } from './drawing.js'

export interface AddDrawingRequest {
  readonly layoutId: string
  readonly drawing: Drawing
}
