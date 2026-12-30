import { type PineEditorCursor } from "./pine-editor-cursor.js"

export interface PineEditorSession {
  readonly activeId?: string | undefined
  readonly name: string
  readonly source: string
  readonly savedName?: string | undefined
  readonly savedSource?: string | undefined
  readonly cursor: PineEditorCursor
}
