import { z } from 'zod'

export const paramSetRunTypeSchema = z.enum(['optimisation', 'walk-forward'])
