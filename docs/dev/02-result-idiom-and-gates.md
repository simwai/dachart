# 02-result-idiom-and-gates

How failures flow through the codebase, and the two suite gates that
enforce the idiom and the package boundaries. Both gates are tests:
they run with `pnpm test`, and a violation is a red suite, not a
review comment.

## 1. The Result idiom

- Operations that can fail return a `Result` from `super-result`.
  The caller handles both branches; there is no unwrapping helper
  chain (`.map`, `.andThen`, `.match` are not used), and a promise's
  `.catch()` is never the error path.
- `from()` wraps exactly one call at a boundary (a throwing library,
  a tracker, a fetch) and turns its outcome into a Result on the
  spot. Do not hand-wrap `try/catch` around code that a `from()` at
  the boundary covers.
- On the API, an error is a value: services return
  `err(new HttpProblem(...))`, and one responder renders Results as
  RFC 7807 problem JSON. `HttpProblem` is never thrown.
- Validation happens at boundaries with Zod (environment, API
  payloads, stored records). There is no manual field-by-field
  validation, and no unguarded `as` cast: a cast states the exact
  shape it relies on, next to the check that justifies it.
- `throw` survives only where it is not an error flow. The complete
  allowlist, with the reason each entry carries in the gate:

| File                                              | Reason (as recorded in the gate)                                                                                                                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/src/config.ts`                       | Startup configuration: an invalid environment is unrecoverable at boot, so the process refuses to start.                                                                                      |
| `apps/server/src/paper/paper-config.interface.ts` | Startup configuration of the paper service: the same boot rule as the main config.                                                                                                            |
| `apps/server/src/api/register-routes.ts`          | Boot-time invariant: a duplicate route definition is a programmer error detected once while the app is composed, never a request outcome.                                                     |
| `apps/web/src/pine/pine-debugger.ts`              | HaltSignal is the debugger's internal control-flow signal: raised by its own instrumentation hook and caught by its own run loop in the same module; it never crosses a boundary as an error. |

A new exception is argued in the gate, in the open, by adding an
entry with its reason. Slipping one in is not possible: the gate
counts every `throw` in the three source roots.

## 2. One exported declaration per file

Each class, interface, enum, error type and schema lives in its own
file, named after what it exports (kebab-case for files, always;
PascalCase is for identifiers). The idiom gate
(`tests/code-idiom-gate.test.ts`) enforces at most one exported
class, interface or enum per file across
`apps/server/src`, `apps/web/src` and `packages/shared/src`, and
keeps a named allowlist for the files that legitimately hold more
(empty today for multi-declaration files of those kinds).

## 3. The boundary gate

`tests/package-boundaries.test.ts` scans every `.ts` and `.vue`
source in the three packages and fails on:

- an import of `@dachart/server` or a relative path into
  `apps/server` from the web app, and the mirror image from the
  server;
- an import of either app from `packages/shared`.

Both specifiers are checked, by package name and by relative path,
so the rule cannot be dodged with `../` paths. A cross-app need is
an architecture change: the shared contract grows a schema, or the
feature moves. It is never an import.

## 4. Formatting and lint

Prettier owns formatting (repo config: print width 100, no
semicolons in TS sources as configured at this writing) and ESLint
owns correctness. The per-edit gate is formatter, then linter, then
the suite for the touched area. Generated files (the routes index)
are regenerated, never hand-edited.
