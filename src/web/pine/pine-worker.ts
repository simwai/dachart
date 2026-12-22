// Pine Web Worker entry point.
// The engine runs here, off the UI thread: a slow script (the corpus has
// a long tail past 5 s) must never freeze the chart. The worker speaks
// only the shared protocol (src/shared/pine.ts): a run request in, a
// projected result out. Script-level failures are error views inside the
// result; a "failure" response means the host itself broke.

import type { PineWorkerRequest, PineWorkerResponse } from "../../shared/pine.js";
import { runPineScript } from "./pine-runner";

interface WorkerScope {
  onmessage: ((event: MessageEvent<PineWorkerRequest>) => void) | null;
  postMessage: (message: PineWorkerResponse) => void;
}

// The worker global is not the DOM window; narrow it to the two members
// this entry uses instead of pulling in the full worker lib types.
const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, request } = event.data;
  try {
    const result = runPineScript(request);
    scope.postMessage({ kind: "result", id, result });
  } catch (error) {
    scope.postMessage({
      kind: "failure",
      id,
      message: error instanceof Error ? error.message : "The Pine worker failed unexpectedly.",
    });
  }
};
