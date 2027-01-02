import { type StreamCandleMessage } from './stream-candle-message.interface.js'
import { type StreamErrorMessage } from './stream-error-message.interface.js'

export type StreamServerMessage = StreamCandleMessage | StreamErrorMessage
