// Error bodies never carry stack traces, internal paths, or secrets.

import { type ProblemDetails } from './problem-details.interface.js'

export function problemFromUnknown(_error: unknown, instance: string): ProblemDetails {
  // The safety net behind the Result flow: only the truly unexpected
  // (a library throwing past a boundary) lands here, and it always
  // reads as the same 500 problem.
  return {
    type: 'about:blank',
    title: 'Internal Server Error',
    status: 500,
    detail: 'An unexpected error occurred.',
    instance,
  }
}
