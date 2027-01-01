import { type TagBox } from './tag-box.interface.js'

/** One trade marker as its two separately placed parts. */
export interface MarkerParts {
  /** The glyph's base box, floating just off its anchor line. */
  readonly glyph: TagBox
  /**
   * The tag's base box, riding past the glyph at the glyph's base
   * position; absent when the marker carries no text.
   */
  readonly tag?: TagBox
  /** Outward stacking direction: 1 stacks downward, -1 upward. */
  readonly direction: 1 | -1
  /**
   * The marker of the trade the user last jumped to. Priority parts
   * place before all others, so the focused trade's tag claims its
   * base slot instead of losing it to an earlier trade in a dense
   * cluster: a tester jump must always land on a labelled point.
   */
  readonly priority?: boolean
}
