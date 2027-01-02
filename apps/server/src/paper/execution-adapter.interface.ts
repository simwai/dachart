import { type AdapterBalance } from './adapter-balance.interface.js'
import { type AdapterPosition } from './adapter-position.interface.js'
import { type Fill } from './fill.interface.js'
import { type OrderIntent } from './order-intent.interface.js'
import { type PaperInstanceConfig } from './paper-instance-config.interface.js'
import { type Result } from 'super-result'
import { type AdapterKind } from './adapter-kind.type.js'

/**
 * The execution boundary the strategy core never crosses itself: the
 * core emits order intents, an adapter turns them into fills, and the
 * ledger books fills — never intents. Paper is the first adapter; a
 * live adapter slots into this same surface without changing strategy
 * semantics, the cost model, or the instance model.
 */
export interface ExecutionAdapter {
  readonly kind: AdapterKind
  prepare(instance: PaperInstanceConfig): Promise<Result<void, Error>>
  execute(intents: readonly OrderIntent[]): Promise<Result<readonly Fill[], Error>>
  position(): Promise<Result<AdapterPosition, Error>>
  balance(): Promise<Result<AdapterBalance, Error>>
  halt(reason: string): Promise<Result<void, Error>>
}
