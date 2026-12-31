# 05-testing-and-verification

What verifies a change, and what each check actually pins. The
standing rule: no result is reported as passing without its evidence
(the command and its real output, or the inspected `file:line`). A
green suite is evidence for what the suite covers, and for nothing
else.

## 1. The commands

| Command              | What it runs                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `pnpm test`          | The full Vitest suite in `tests/` from the workspace root (126 files, 1,162 tests at the monorepo conversion). |
| `pnpm run typecheck` | `tsc` for shared and server, `vue-tsc` for web, all strict.                                                    |
| `pnpm run lint`      | ESLint (correctness) plus Prettier `--check` over the repo.                                                    |
| `pnpm run format`    | Prettier `--write`.                                                                                            |

## 2. The gates inside the suite

- **Idiom gate** (`tests/code-idiom-gate.test.ts`): every `throw` in
  the three source roots is on the recorded allowlist, and no file
  holds more than one exported class, interface or enum. See
  [02-result-idiom-and-gates](02-result-idiom-and-gates.md).
- **Boundary gate** (`tests/package-boundaries.test.ts`): no
  cross-app imports, by package name or relative path, and shared
  imports no app.
- **i18n parity** (`tests/i18n.test.ts`): the en and de locales
  carry identical keys, so a string added in one language cannot
  ship missing in the other.
- **STERN pinning** (`tests/stern-formula.test.ts`): the formula
  listing renders in KaTeX without an error marker, carries its
  defining fragments in order, has legend and zero-rule text in both
  locales, is wired into the tester dialog, and appears verbatim in
  both user guides.
- **Docs rendering** (`tests/docs-render.test.ts`): both user guides
  render through the in-app renderer with the same section
  structure in both languages, and the STERN definition typesets
  instead of showing its source or a KaTeX error.
- **Behavioural suites**: the Pine engine and debugger baselines,
  the strategy tester and WFO methodology, candle and adapter
  contracts, guest workspace and migration, alerts, shares, paper
  engine and service, auth and password reset. A behaviour change
  updates the suite that pins the behaviour, in the same commit.

## 3. What a change must run

- Every change: the suite for the touched area, plus `typecheck`
  when types move.
- A change to the idiom, a package boundary or a shared schema: the
  full suite.
- A change to the user guides: the docs-rendering and STERN tests
  (they are part of the full suite), and a look at the rendered docs
  page, because the suite proves the markup renders, not that the
  text reads well.
- A change to a delivered surface: the full suite, typecheck, lint,
  and the staging deploy with its smoke (section 4).

## 4. The staging smoke

Activation on staging or production runs `deploy/dachart-smoke.sh`
as part of `dachart-deploy.sh activate`: service active, health
answers, login answers, an authenticated layout read answers, and
the served page is the expected target's page (the staging banner
on staging, none on production). A failed smoke rolls the
activation back automatically; a green smoke is the evidence a
release is live, and the release id is the unit of every report
about it.
