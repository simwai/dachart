import { err, from, ok, type Result } from 'super-result'

import { type PineWorkerResponse } from '@dachart/shared/pine-worker-response.type.js'
import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'

import { type WfoExecutor } from './wfo-executor.interface.js'
import { type WfoPoolScope } from './wfo-pool-scope.interface.js'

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
 *
 * One pool serves the whole app (sharedWfoPool below): it is
 * bounded by the device budget wfoPoolSize computes, its workers
 * are created once and reused by every job, and each execution
 * runs under its own scope (see WfoPoolScope) so a job can stop
 * exactly its own runs. The per-job pools this replaced oversubscribed
 * the device whenever two jobs ran at once — each spawned a full
 * device-sized pool of its own — and paid the workers' startup
 * (module and engine load) again for every single job.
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
  readonly scope: string | undefined
  /** Set by cancelScope while the run is in flight: the worker
   * finishes it (another scope's runs must not be disturbed),
   * and the result is discarded for the stopped error instead of
   * being delivered. */
  discarded: boolean
}

interface PoolWorker {
  readonly worker: Worker
  busy: boolean
  pendingId: number | undefined
}

interface QueuedRun {
  readonly request: PineRunRequest
  readonly resolve: (result: Result<PineRunResult, Error>) => void
  readonly scope: string | undefined
}

export class WfoPool {
  private readonly _workers: PoolWorker[] = []
  private readonly _pending = new Map<number, PendingRun>()
  private readonly _queue: QueuedRun[] = []
  private readonly _cancelledScopes = new Set<string>()
  private _nextId = 1
  private _terminated = false

  constructor(size: number) {
    for (let i = 0; i < Math.max(1, size); i += 1) {
      this._workers.push(this._createWorker())
    }
  }

  run(request: PineRunRequest, scope?: string): Promise<Result<PineRunResult, Error>> {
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
    // A run handed to a scope that was already cancelled fails the
    // same way: the cancel is the scope's finish line, and a late
    // run (the finish-boundary winner re-run again, this time one
    // await past a scope cancel) must settle, not execute.
    if (scope !== undefined && this._cancelledScopes.has(scope)) {
      return Promise.resolve(err(new Error(POOL_STOPPED_MESSAGE)))
    }
    return new Promise<Result<PineRunResult, Error>>((resolve) => {
      this._queue.push({ request: plainWfoRequest(request), resolve, scope })
      this._pump()
    })
  }

  /** The execution handle for one scope on this pool. The scope's
   * identity is the caller's to choose; it must be unique per
   * execution, because cancel is remembered by name. */
  scoped(scope: string): WfoPoolScope {
    return {
      run: (request: PineRunRequest) => this.run(request, scope),
      cancel: () => this.cancelScope(scope),
    }
  }

  /** Stop one scope: its queued runs fail at once, its in-flight
   * runs are discarded when they land, and its later runs fail at
   * the door. The workers — and every other scope's runs on them —
   * are untouched: on the shared pool, this is a job's whole stop,
   * where a per-job pool used to be terminated outright. */
  cancelScope(scope: string): void {
    this._cancelledScopes.add(scope)
    for (let i = this._queue.length - 1; i >= 0; i -= 1) {
      const queued = this._queue[i] as QueuedRun
      if (queued.scope === scope) {
        this._queue.splice(i, 1)
        queued.resolve(err(new Error(POOL_STOPPED_MESSAGE)))
      }
    }
    for (const pending of this._pending.values()) {
      if (pending.scope === scope) {
        pending.discarded = true
      }
    }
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
        if (pending.discarded) {
          // The run's scope was cancelled while it executed: the
          // result is dropped and the run reports the stop, the
          // same verdict its queued siblings got at cancel time.
          pending.resolve(err(new Error(POOL_STOPPED_MESSAGE)))
        } else {
          pending.resolve(
            response.kind === 'result'
              ? ok(response.result)
              : err(
                  new Error(
                    response.kind === 'failure' ? response.message : 'Unexpected response.',
                  ),
                ),
          )
        }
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
          pending.resolve(
            err(
              new Error(
                pending.discarded
                  ? POOL_STOPPED_MESSAGE
                  : 'A walk-forward worker hit an unexpected error.',
              ),
            ),
          )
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
      this._pending.set(id, { resolve: queued.resolve, scope: queued.scope, discarded: false })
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

let _sharedPool: WfoPool | undefined

/**
 * The app's one walk-forward pool: bounded by the device budget,
 * created on first use, and shared by every job and every panel
 * probe for the page's lifetime. Jobs hold scopes on it, never
 * the pool itself, so no job's start, cancel or settle can create
 * or destroy workers another job depends on — and the device
 * never carries more workers than its budget allows, however
 * many jobs run at once.
 */
export function sharedWfoPool(): WfoPool {
  if (_sharedPool === undefined) {
    _sharedPool = new WfoPool(wfoPoolSize())
  }
  return _sharedPool
}

/** Test seam: stop the shared pool and forget it, so the next
 * sharedWfoPool call builds a fresh one. */
export function resetSharedWfoPool(): void {
  _sharedPool?.terminate()
  _sharedPool = undefined
}
