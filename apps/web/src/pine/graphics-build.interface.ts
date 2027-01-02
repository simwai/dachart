import { type GraphicsItem } from './graphics-item.type.js'

export interface GraphicsBuild {
  readonly items: readonly GraphicsItem[]
  /**
   * Drawing kinds this renderer does not draw. Surfaced in the
   * editor, so a kind the renderer cannot paint is a disclosed
   * limitation, never a silent drop.
   */
  readonly unrenderedKinds: readonly string[]
}
