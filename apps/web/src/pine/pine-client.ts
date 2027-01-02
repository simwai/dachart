import { err, ok, type Result } from 'super-result'

import { type PineWorkerResponse } from '@dachart/shared/pine-worker-response.type.js'
import { type PineDebugRequest } from '@dachart/shared/pine-debug-request.interface.js'
import { type PineDebugResult } from '@dachart/shared/pine-debug-result.interface.js'
import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'

interface PendingRun {
  readonly resolve: (result: Result<PineRunResult, Error>) => void
}

interface PendingDebug {
  readonly resolve: (result: Result<PineDebugResult, Error>) => void
}

export class PineClient {
  private _worker: Worker | undefined
  private _nextId = 1
  private readonly _pending = new Map<number, PendingRun>()
  private readonly _pendingDebug = new Map<number, PendingDebug>()

  run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    const worker = this._ensureWorker()
    const id = this._nextId
    this._nextId += 1
    return new Promise<Result<PineRunResult, Error>>((resolve) => {
      this._pending.set(id, { resolve })
      worker.postMessage({ kind: 'run', id, request })
    })
  }

  debug(request: PineDebugRequest): Promise<Result<PineDebugResult, Error>> {
    const worker = this._ensureWorker()
    const id = this._nextId
    this._nextId += 1
    return new Promise<Result<PineDebugResult, Error>>((resolve) => {
      this._pendingDebug.set(id, { resolve })
      worker.postMessage({ kind: 'debug', id, request })
    })
  }

  terminate(): void {
    if (this._worker) {
      this._worker.terminate()
      this._worker = undefined
    }
    for (const pending of this._pending.values()) {
      pending.resolve(err(new Error('The Pine worker was stopped.')))
    }
    this._pending.clear()
    for (const pending of this._pendingDebug.values()) {
      pending.resolve(err(new Error('The Pine worker was stopped.')))
    }
    this._pendingDebug.clear()
  }

  private _ensureWorker(): Worker {
    if (this._worker) {
      return this._worker
    }
    const worker = new Worker(new URL('./pine-worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', (event: MessageEvent<PineWorkerResponse>) => {
      const response = event.data
      if (response.kind === 'result') {
        const pending = this._pending.get(response.id)
        if (!pending) {
          return
        }
        this._pending.delete(response.id)
        pending.resolve(ok(response.result))
        return
      }
      if (response.kind === 'debug-result') {
        const pending = this._pendingDebug.get(response.id)
        if (!pending) {
          return
        }
        this._pendingDebug.delete(response.id)
        pending.resolve(ok(response.result))
        return
      }
      const runPending = this._pending.get(response.id)
      if (runPending) {
        this._pending.delete(response.id)
        runPending.resolve(err(new Error(response.message)))
        return
      }
      const debugPending = this._pendingDebug.get(response.id)
      if (debugPending) {
        this._pendingDebug.delete(response.id)
        debugPending.resolve(err(new Error(response.message)))
      }
    })
    worker.addEventListener('error', () => {
      // A worker-level error (e.g. the bundle failed to load) fails every
      // pending request; the next request builds a fresh worker.
      for (const pending of this._pending.values()) {
        pending.resolve(err(new Error('The Pine worker hit an unexpected error.')))
      }
      this._pending.clear()
      for (const pending of this._pendingDebug.values()) {
        pending.resolve(err(new Error('The Pine worker hit an unexpected error.')))
      }
      this._pendingDebug.clear()
      this._worker = undefined
    })
    this._worker = worker
    return worker
  }
}
