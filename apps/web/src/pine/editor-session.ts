import { from } from 'super-result'

import { z } from 'zod'

import { type PineEditorSession } from './pine-editor-session.interface.js'

export const EDITOR_SESSION_STORAGE_KEY = 'dachart.pine.editorSession.v1'

const editorSessionSchema = z.object({
  activeId: z.string().min(1).optional(),
  name: z.string(),
  source: z.string(),
  savedName: z.string().optional(),
  savedSource: z.string().optional(),
  cursor: z.object({
    line: z.number().int().positive(),
    col: z.number().int().positive(),
  }),
})

export function parseEditorSession(raw: string | null): PineEditorSession | undefined {
  if (!raw) {
    return undefined
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return undefined
  }
  const result = editorSessionSchema.safeParse(parsed.value)
  return result.success ? result.data : undefined
}

export function serializeEditorSession(session: PineEditorSession): string {
  return JSON.stringify(session)
}

export function loadEditorSession(): PineEditorSession | undefined {
  const stored = from(() => localStorage.getItem(EDITOR_SESSION_STORAGE_KEY))
  return parseEditorSession(stored.ok ? stored.value : null)
}
