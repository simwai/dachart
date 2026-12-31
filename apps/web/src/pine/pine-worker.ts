// The engine runs off the UI thread: a slow script must never freeze the
// chart. Script-level failures are error views inside the result; a
// "failure" response means the host itself broke.
import type { PineWorkerRequest, PineWorkerResponse } from '@dachart/shared/pine.js'
import { debugPineScript } from './pine-debugger'
import { runPineScript } from '@dachart/shared/pine-runner.js'

interface WorkerScope {
  onmessage: ((event: MessageEvent<PineWorkerRequest>) => void) | null
  postMessage: (message: PineWorkerResponse) => void
}

// The worker global is not the DOM window; narrow it to the two members
// this entry uses instead of pulling in the full worker lib types.
const scope = self as unknown as WorkerScope

scope.onmessage = (event) => {
  const message = event.data
  try {
    if (message.kind === 'debug') {
      const result = debugPineScript(message.request)
      scope.postMessage({ kind: 'debug-result', id: message.id, result })
      return
    }
    const result = runPineScript(message.request)
    scope.postMessage({ kind: 'result', id: message.id, result })
  } catch (error) {
    scope.postMessage({
      kind: 'failure',
      id: message.id,
      message: error instanceof Error ? error.message : 'The Pine worker failed unexpectedly.',
    })
  }
}
