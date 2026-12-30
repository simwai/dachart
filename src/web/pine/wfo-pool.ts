import { err, ok, type Result } from "super-result"

import type { PineRunRequest, PineRunResult, PineWorkerResponse } from "../../shared/pine.js"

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

  constructor(size: number) {
    for (let i = 0; i < Math.max(1, size); i += 1) {
      this._workers.push(this._createWorker())
    }
  }

  run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    return new Promise<Result<PineRunResult, Error>>((resolve) => {
      this._queue.push({ request, resolve })
      this._pump()
    })
  }

  /** Stop everything: in-flight and queued runs fail, workers die.
   * Completed folds live in the runner, not here, so a cancel loses
   * only the fold that was mid-flight. */
  terminate(): void {
    for (const entry of this._workers) {
      entry.worker.terminate()
      entry.busy = false
      entry.pendingId = undefined
    }
    this._workers.length = 0
    for (const pending of this._pending.values()) {
      pending.resolve(err(new Error("The walk-forward pool was stopped.")))
    }
    this._pending.clear()
    for (const queued of this._queue) {
      queued.resolve(err(new Error("The walk-forward pool was stopped.")))
    }
    this._queue.length = 0
  }

  private _createWorker(): PoolWorker {
    const worker = new Worker(new URL("./pine-worker.ts", import.meta.url), { type: "module" })
    const entry: PoolWorker = { worker, busy: false, pendingId: undefined }
    worker.addEventListener("message", (event: MessageEvent<PineWorkerResponse>) => {
      const response = event.data
      const pending = this._pending.get(response.id)
      entry.busy = false
      entry.pendingId = undefined
      if (pending) {
        this._pending.delete(response.id)
        pending.resolve(
          response.kind === "result"
            ? ok(response.result)
            : err(
                new Error(response.kind === "failure" ? response.message : "Unexpected response."),
              ),
        )
      }
      this._pump()
    })
    worker.addEventListener("error", () => {
      // A worker-level failure fails its in-flight run; the pool
      // replaces the worker so the batch can continue on the rest.
      const pendingId = entry.pendingId
      if (pendingId !== undefined) {
        const pending = this._pending.get(pendingId)
        if (pending) {
          this._pending.delete(pendingId)
          pending.resolve(err(new Error("A walk-forward worker hit an unexpected error.")))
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
      entry.worker.postMessage({ kind: "run", id, request: queued.request })
    }
  }
}
