import { type StreamSubscribeMessage } from './stream-subscribe-message.interface.js'
import { type StreamUnsubscribeMessage } from './stream-unsubscribe-message.interface.js'

export type StreamClientMessage = StreamSubscribeMessage | StreamUnsubscribeMessage
