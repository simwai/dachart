// The engine runs off the UI thread: a slow script must never freeze the
// chart. Script-level failures are error views inside the result; a
// "failure" response means the host itself broke.
import { type PineWorkerRequest } from '@dachart/shared/pine-worker-request.type.js'
import { type PineWorkerResponse } from '@dachart/shared/pine-worker-response.type.js'
import { debugPineScript } from './pine-debugger'
import { runPineScript } from '@dachart/shared/pine-runner.js'
import { createPineSessionRunner } from '@dachart/shared/pine-session-runner.js'
import { withRunMetrics } from '@dachart/shared/run-metrics.js'

interface WorkerScope {
  onmessage: ((event: MessageEvent<PineWorkerRequest>) => void) | null
  postMessage: (message: PineWorkerResponse) => void
}

// The worker global is not the DOM window; narrow it to the two members
// this entry uses instead of pulling in the full worker lib types.
const scope = self as unknown as WorkerScope

// Lean requests are the batch consumers (walk-forward, the
// optimiser): grids of candidates over one script and candle set,
// differing only in input overrides. They run through the session
// runner, which prepares the script once per worker and reuses it
// across the batch with results identical to runPineScript's
// (pinned by tests/pine-session-runner.test.ts). Every other run —
// the chart's own strategy runs above all — keeps the single-run
// path untouched.
const sessionRunner = createPineSessionRunner()

scope.onmessage = (event) => {
  const message = event.data
  try {
    if (message.kind === 'debug') {
      const result = debugPineScript(message.request)
      scope.postMessage({ kind: 'debug-result', id: message.id, result })
      return
    }
    const ran =
      message.request.lean === true
        ? sessionRunner.run(message.request)
        : runPineScript(message.request)
    // Batch requests that named a metrics timeframe get their
    // scoring here, in the worker, so the UI thread never
    // recomputes metrics over the result (see run-metrics).
    const result = withRunMetrics(message.request, ran)
    scope.postMessage({ kind: 'result', id: message.id, result })
  } catch (error) {
    scope.postMessage({
      kind: 'failure',
      id: message.id,
      message: error instanceof Error ? error.message : 'The Pine worker failed unexpectedly.',
    })
  }
}
