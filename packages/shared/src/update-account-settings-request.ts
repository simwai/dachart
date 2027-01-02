import { z } from 'zod'

/**
 * The account settings a client may change about itself. v1 carries
 * exactly one setting: the Community Best opt-out. True means the
 * account's run winners no longer challenge for Community Best
 * titles, and any title the account currently holds is withdrawn.
 */
export const updateAccountSettingsRequestSchema = z.object({
  communityBestOptOut: z.boolean(),
})

export type UpdateAccountSettingsRequest = z.infer<typeof updateAccountSettingsRequestSchema>
