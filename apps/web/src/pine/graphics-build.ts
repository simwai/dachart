import { type GraphicsItem } from "./script-graphics.js"

export interface GraphicsBuild {
  readonly items: readonly GraphicsItem[]
  /** Drawing kinds this renderer does not draw (tables, linefills). */
  readonly unrenderedKinds: readonly string[]
}
