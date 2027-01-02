import { z } from 'zod'

export const paramSetInputsSchema = z.record(
  z.string(),
  z.union([z.number(), z.string(), z.boolean()]),
)
