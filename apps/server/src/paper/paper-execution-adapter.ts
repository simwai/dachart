import { type AdapterBalance } from './adapter-balance.interface.js'
import { type AdapterPosition } from './adapter-position.interface.js'
import { type ExecutionAdapter } from './execution-adapter.interface.js'
import { type Fill } from './fill.interface.js'
import { type OrderIntent } from './order-intent.interface.js'
import { type PaperLedgerView } from './paper-ledger-view.interface.js'
import { type Result, ok } from 'super-result'

/**
 * The paper adapter books the engine's own fills: the price is the
 * engine's fill price (next-bar-open entries, close-cross exits,
 * slippage already applied against the trader), the timestamp is the
 * fill bar's open — never the wall-clock moment of the evaluation, so
 * a late evaluation books the same fills as an on-time one.
 */
export class PaperExecutionAdapter implements ExecutionAdapter {
  readonly kind = 'paper' as const
  private readonly _ledger: PaperLedgerView

  constructor(ledger: PaperLedgerView) {
    this._ledger = ledger
  }

  async prepare(): Promise<Result<void, Error>> {
    return ok(undefined)
  }

  async execute(intents: readonly OrderIntent[]): Promise<Result<readonly Fill[], Error>> {
    const fills: Fill[] = []
    for (const intent of intents) {
      const existing = await this._ledger.fillForIntent(intent.intentId)
      if (existing !== undefined) {
        fills.push(existing)
        continue
      }
      fills.push({
        intentId: intent.intentId,
        filledAtMs: intent.fillTimeMs,
        price: intent.engineRefPrice,
        qty: intent.qty,
        fee: 0,
      })
    }
    return ok(fills)
  }

  async position(): Promise<Result<AdapterPosition, Error>> {
    return ok(await this._ledger.position())
  }

  async balance(): Promise<Result<AdapterBalance, Error>> {
    return ok(await this._ledger.balance())
  }

  async halt(): Promise<Result<void, Error>> {
    return ok(undefined)
  }
}
