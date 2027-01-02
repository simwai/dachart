import { z } from 'zod'

export const communityOutcomeSchema = z.enum(['champion', 'challenged', 'gated', 'none'])
