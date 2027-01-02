import { type PaperPosition } from '@dachart/shared/paper.js'
import { type BookedEvent } from './booked-event.interface.js'
import { type BookedFunding } from './booked-funding.interface.js'
import { type BookedPosition } from './booked-position.interface.js'
import { type BookedTrade } from './booked-trade.interface.js'

/** Everything one evaluation decided, committed by bookEvaluation in
 * a single transaction with the watermark advance. */
export interface EvaluationBooking {
  readonly trades: readonly BookedTrade[]
  readonly funding: readonly BookedFunding[]
  readonly fundingIncomplete: boolean
  readonly position: BookedPosition | null
  readonly strategyPosition: PaperPosition | null
  readonly markPrice: number
  readonly watermarkMs: number
  readonly startedBarMs?: number
  readonly events: readonly BookedEvent[]
}
