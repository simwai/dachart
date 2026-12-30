import { ok, type Result } from "super-result"

/**
 * The execution boundary the strategy core never crosses itself: the
 * core emits order intents, an adapter turns them into fills, and the
 * ledger books fills — never intents. Paper is the first adapter; a
 * live adapter slots into this same surface without changing strategy
 * semantics, the cost model, or the instance model.
 */
export type AdapterKind = "paper" | "live"

export interface OrderIntent {
  readonly instanceId: string
  /** Deterministic: instance + engine trade id + leg. A repeated
   * delivery of the same intent is a no-op returning the original fill. */
  readonly intentId: string
  readonly side: "buy" | "sell"
  readonly qty: number
  readonly kind: "entry" | "exit" | "reversal-leg"
  /** The closed bar whose close produced the signal. */
  readonly reasonBarTimeMs: number
  /** The bar open at which the engine fills this intent. */
  readonly fillTimeMs: number
  /** The engine's fill price for this intent, costs already inside. */
  readonly engineRefPrice: number
  readonly engineTradeId: string
}

export interface Fill {
  readonly intentId: string
  readonly filledAtMs: number
  readonly price: number
  readonly qty: number
  /** Commission charged on this fill. Paper reports 0 because the
   * engine's fill price and trade P&L already carry the commission;
   * charging it again here would count the same cost twice. */
  readonly fee: number
  readonly venueRef?: string
}

export interface AdapterPosition {
  readonly qty: number
  readonly avgPrice: number
}

export interface AdapterBalance {
  readonly cash: number
  readonly currency: string
}

export interface PaperInstanceConfig {
  readonly id: string
  readonly currency: string
}

export interface ExecutionAdapter {
  readonly kind: AdapterKind
  prepare(instance: PaperInstanceConfig): Promise<Result<void, Error>>
  execute(intents: readonly OrderIntent[]): Promise<Result<readonly Fill[], Error>>
  position(): Promise<Result<AdapterPosition, Error>>
  balance(): Promise<Result<AdapterBalance, Error>>
  halt(reason: string): Promise<Result<void, Error>>
}

/** The ledger reads the paper adapter reconciles against after every
 * execute(): fills already booked, and the account's own truth. */
export interface PaperLedgerView {
  fillForIntent(intentId: string): Promise<Fill | undefined>
  position(): Promise<AdapterPosition>
  balance(): Promise<AdapterBalance>
}

/**
 * The paper adapter books the engine's own fills: the price is the
 * engine's fill price (next-bar-open entries, close-cross exits,
 * slippage already applied against the trader), the timestamp is the
 * fill bar's open — never the wall-clock moment of the evaluation, so
 * a late evaluation books the same fills as an on-time one.
 */
export class PaperExecutionAdapter implements ExecutionAdapter {
  readonly kind = "paper" as const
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
