import { z } from 'zod'

/** The one editable field of a named set: its name. */
export const renameParamSetRequestSchema = z.object({
  name: z.string().min(1).max(60),
})

export type RenameParamSetRequest = z.infer<typeof renameParamSetRequestSchema>
