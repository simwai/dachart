// Main-thread client for the Pine worker.
// Owns the Worker instance (imperative, outside reactivity -- the same
// pattern as the market store's socket) and correlates responses to the
// promises handed out by `run`. A run that fails at the host level
// rejects; script-level failures resolve as results with error views.

import { err, ok, type Result } from "super-result";

import type { PineRunRequest, PineRunResult, PineWorkerResponse } from "../../shared/pine.js";

interface PendingRun {
  readonly resolve: (result: Result<PineRunResult, Error>) => void;
}

export class PineClient {
  private _worker: Worker | undefined;
  private _nextId = 1;
  private readonly _pending = new Map<number, PendingRun>();

  run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    const worker = this._ensureWorker();
    const id = this._nextId;
    this._nextId += 1;
    return new Promise<Result<PineRunResult, Error>>((resolve) => {
      this._pending.set(id, { resolve });
      worker.postMessage({ kind: "run", id, request });
    });
  }

  /** Drop the worker (pending runs fail); the next run starts a fresh one. */
  terminate(): void {
    if (this._worker) {
      this._worker.terminate();
      this._worker = undefined;
    }
    for (const pending of this._pending.values()) {
      pending.resolve(err(new Error("The Pine worker was stopped.")));
    }
    this._pending.clear();
  }

  private _ensureWorker(): Worker {
    if (this._worker) {
      return this._worker;
    }
    const worker = new Worker(new URL("./pine-worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (event: MessageEvent<PineWorkerResponse>) => {
      const response = event.data;
      const pending = this._pending.get(response.id);
      if (!pending) {
        return;
      }
      this._pending.delete(response.id);
      if (response.kind === "result") {
        pending.resolve(ok(response.result));
      } else {
        pending.resolve(err(new Error(response.message)));
      }
    });
    worker.addEventListener("error", () => {
      // A worker-level error (e.g. the bundle failed to load) fails every
      // pending run; the next run builds a fresh worker.
      for (const pending of this._pending.values()) {
        pending.resolve(err(new Error("The Pine worker hit an unexpected error.")));
      }
      this._pending.clear();
      this._worker = undefined;
    });
    this._worker = worker;
    return worker;
  }
}
