import { type drawingSchema } from './drawing.js'
import { type PublishedPane } from './share.js'
import { type z } from 'zod'

export interface ShareView {
  readonly layoutName: string
  readonly publishedAt: string
  readonly panes: readonly PublishedPane[]
  readonly drawings: ReadonlyArray<z.infer<typeof drawingSchema>>
}
