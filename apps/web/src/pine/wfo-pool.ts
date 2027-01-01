import { err, from, ok, type Result } from 'super-result'

import type { PineWorkerResponse } from '@dachart/shared/pine.js'
import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'

/**
 * The request a caller hands over can carry Vue-reactive values: the
 * candles the tester passes in live in store state, so every candle
 * arrives as a reactive proxy, and a worker postMessage cannot
 * structured-clone a proxy (it throws DataCloneError). The request
 * therefore crosses the seam as plain data, copied field by field —
 * the same rule the pine store's debug path follows for its
 * breakpoints array. The runner slices the candle array per fold,
 * which keeps the elements' identity, so the copy belongs here at
 * post time, not in any caller.
 */
export function plainWfoRequest(request: PineRunRequest): PineRunRequest {
  return {
    ...request,
    candles: request.candles.map((candle) => ({ ...candle })),
    inputs: { ...request.inputs },
    ...(request.properties !== undefined ? { properties: { ...request.properties } } : {}),
  }
}

/**
 * The walk-forward worker pool: dedicated module workers speaking
 * the same id-matched protocol as the interactive PineClient, which
 * is deliberately not reused — an optimisation batch must never queue
 * behind, or block, the chart's own strategy runs. One worker
 * executes one run at a time; the pool hands queued runs to free
 * workers in submission order, and result collection is by id, so
 * completion order cannot leak into the procedure's semantics.
 */
export function wfoPoolSize(): number {
  const cores = navigator.hardwareConcurrency ?? 4
  const memory = (navigator as { deviceMemory?: number }).deviceMemory
  if (cores <= 4 || (memory !== undefined && memory <= 4)) {
    return 2
  }
  return Math.min(cores - 1, 4)
}

/** The one failure every run of a stopped pool reports, whether
 * it was in flight, queued, or handed over after the stop. */
const POOL_STOPPED_MESSAGE = 'The walk-forward pool was stopped.'

interface PendingRun {
  readonly resolve: (result: Result<PineRunResult, Error>) => void
}

interface PoolWorker {
  readonly worker: Worker
  busy: boolean
  pendingId: number | undefined
}

interface QueuedRun {
  readonly request: PineRunRequest
  readonly resolve: (result: Result<PineRunResult, Error>) => void
}

export class WfoPool {
  private readonly _workers: PoolWorker[] = []
  private readonly _pending = new Map<number, PendingRun>()
  private readonly _queue: QueuedRun[] = []
  private _nextId = 1
  private _terminated = false

  constructor(size: number) {
    for (let i = 0; i < Math.max(1, size); i += 1) {
      this._workers.push(this._createWorker())
    }
  }

  run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    // A stopped pool fails a run handed over late the same way it
    // fails the ones it was carrying: queueing it would park the
    // promise behind workers that no longer exist, and the caller
    // awaiting it (the runner, behind it the panel's settle) would
    // never continue. This fail-fast is what makes a cancel that
    // lands at a run's finish boundary settle instead of strand —
    // the single-window runner issues its winner re-run after the
    // search loop, one await past the moment a cancel terminates
    // the pool (2026-12-31).
    if (this._terminated) {
      return Promise.resolve(err(new Error(POOL_STOPPED_MESSAGE)))
    }
    return new Promise<Result<PineRunResult, Error>>((resolve) => {
      this._queue.push({ request: plainWfoRequest(request), resolve })
      this._pump()
    })
  }

  /** Stop everything: in-flight and queued runs fail, workers die.
   * Completed folds live in the runner, not here, so a cancel loses
   * only the fold that was mid-flight. The pool stays stopped:
   * terminate is idempotent, and later runs fail at the door. */
  terminate(): void {
    this._terminated = true
    for (const entry of this._workers) {
      entry.worker.terminate()
      entry.busy = false
      entry.pendingId = undefined
    }
    this._workers.length = 0
    for (const pending of this._pending.values()) {
      pending.resolve(err(new Error(POOL_STOPPED_MESSAGE)))
    }
    this._pending.clear()
    for (const queued of this._queue) {
      queued.resolve(err(new Error(POOL_STOPPED_MESSAGE)))
    }
    this._queue.length = 0
  }

  private _createWorker(): PoolWorker {
    const worker = new Worker(new URL('./pine-worker.ts', import.meta.url), { type: 'module' })
    const entry: PoolWorker = { worker, busy: false, pendingId: undefined }
    worker.addEventListener('message', (event: MessageEvent<PineWorkerResponse>) => {
      const response = event.data
      const pending = this._pending.get(response.id)
      entry.busy = false
      entry.pendingId = undefined
      if (pending) {
        this._pending.delete(response.id)
        pending.resolve(
          response.kind === 'result'
            ? ok(response.result)
            : err(
                new Error(response.kind === 'failure' ? response.message : 'Unexpected response.'),
              ),
        )
      }
      this._pump()
    })
    worker.addEventListener('error', () => {
      // A worker-level failure fails its in-flight run; the pool
      // replaces the worker so the batch can continue on the rest.
      const pendingId = entry.pendingId
      if (pendingId !== undefined) {
        const pending = this._pending.get(pendingId)
        if (pending) {
          this._pending.delete(pendingId)
          pending.resolve(err(new Error('A walk-forward worker hit an unexpected error.')))
        }
      }
      const index = this._workers.indexOf(entry)
      if (index >= 0) {
        this._workers[index] = this._createWorker()
      }
      this._pump()
    })
    return entry
  }

  private _pump(): void {
    for (const entry of this._workers) {
      if (entry.busy || this._queue.length === 0) {
        continue
      }
      const queued = this._queue.shift() as QueuedRun
      const id = this._nextId
      this._nextId += 1
      entry.busy = true
      entry.pendingId = id
      this._pending.set(id, { resolve: queued.resolve })
      // A post that cannot be made (an uncloneable field that slipped
      // the plain copy, a dead worker) fails this run as a Result, so
      // the caller surfaces it like any other failed run instead of
      // dying as an unhandled throw inside the pump.
      const posted = from(() =>
        entry.worker.postMessage({ kind: 'run', id, request: queued.request }),
      )
      if (!posted.ok) {
        this._pending.delete(id)
        entry.busy = false
        entry.pendingId = undefined
        queued.resolve(err(posted.error))
      }
    }
  }
}
