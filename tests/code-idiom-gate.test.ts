import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
// The workspace packages replaced the single src/ tree; the gate scans
// every package's sources, keyed by repo-relative paths as before.
const sourceRoots = [
  join(repoRoot, 'apps', 'server', 'src'),
  join(repoRoot, 'apps', 'web', 'src'),
  join(repoRoot, 'packages', 'shared', 'src'),
]

function allSourceFiles(): string[] {
  return sourceRoots.flatMap((root) => sourceFiles(root))
}

/**
 * The throw allowlist (Simon's rule, 2026-12-30): error flows return
 * Results; a throw may survive only where it is not an error flow.
 * Every entry names its reason, and the gate fails on any throw
 * outside this list, so a new exception has to be argued here, in the
 * open, instead of slipping in.
 */
const THROW_ALLOWLIST: Readonly<Record<string, string>> = {
  'apps/server/src/config.ts':
    'Startup configuration: an invalid environment is unrecoverable at boot, so the process refuses to start.',
  'apps/server/src/paper/load-paper-config.ts':
    'Startup configuration of the paper service: the same boot rule as the main config.',
  'apps/server/src/api/routing/mount-routes.ts':
    'Boot-time invariant: a duplicate route definition is a programmer error detected once while the app is composed, never a request outcome.',
  'apps/server/src/data/symbol-matching.ts':
    'Matrix invariant in the Damerau-Levenshtein core: a cell read before it was set, or a row written outside the matrix, is a programmer error inside a pure function whose indices are bounded by the two input lengths by construction, never a request outcome.',
  'apps/server/src/db/migrations/1799280000000-ForeignKeyRepair.ts':
    'Migration abort: TypeORM migrations have no Result flow — throwing is the only way to refuse the migration and roll it back, which is exactly what orphaned rows and a failed foreign_key_check require.',
  'apps/web/src/pine/pine-debugger.ts':
    "HaltSignal is the Pine debugger's internal control-flow signal: raised by its own instrumentation hook and caught by its own run loop in the same module; it never crosses a boundary as an error.",
  'apps/server/src/data/ccxt-adapter.ts':
    'The CCXT watch seam is throw-based end to end (the venue watch methods throw; the stream loop catch is the boundary that turns a throw into the reconnect path). The one throw guards a programmer-error invariant — a timeframe outside the shared ladder, which the stream layer has already validated — never a request outcome.',
}

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.vue')) {
      files.push(path)
    }
  }
  return files
}

/** The script sources of a file: the whole file for .ts, the script blocks for .vue. */
function scriptSources(path: string): string[] {
  const text = readFileSync(path, 'utf8')
  if (!path.endsWith('.vue')) {
    return [text]
  }
  const blocks: string[] = []
  const pattern = /<script[^>]*>([\s\S]*?)<\/script>/g
  for (const match of text.matchAll(pattern)) {
    blocks.push(match[1] ?? '')
  }
  return blocks
}

/**
 * Files exempt from the one-exported-declaration rule, each with its
 * reason. Empty today: every src file holds at most one exported
 * class/interface/enum. A new entry has to be argued here, in the
 * open, the same way a throw exception is.
 */
const DECLARATION_LIMIT_EXCEPTIONS: Readonly<Record<string, string>> = {}

function exportedDeclarationNames(source: string): string[] {
  const parsed = ts.createSourceFile('gate.ts', source, ts.ScriptTarget.Latest, true)
  const names: string[] = []
  for (const statement of parsed.statements) {
    const isDeclaration =
      ts.isClassDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isEnumDeclaration(statement)
    const isExported = statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    )
    if (isDeclaration && statement.name !== undefined && isExported) {
      names.push(statement.name.text)
    }
  }
  return names
}

function throwLines(source: string): number[] {
  const parsed = ts.createSourceFile('gate.ts', source, ts.ScriptTarget.Latest, true)
  const lines: number[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isThrowStatement(node)) {
      lines.push(parsed.getLineAndCharacterOfPosition(node.getStart()).line + 1)
    }
    node.forEachChild(visit)
  }
  visit(parsed)
  return lines
}

/**
 * Iteration is for...of (Simon's rule from his perplexity-prompts):
 * a forEach callback cannot break or skip visibly — its return reads
 * like a function exit but only ends one iteration — so loops state
 * their control flow in the open instead of hiding it in a callback.
 */
function forEachCallLines(source: string): number[] {
  const parsed = ts.createSourceFile('gate.ts', source, ts.ScriptTarget.Latest, true)
  const lines: number[] = []
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'forEach'
    ) {
      lines.push(parsed.getLineAndCharacterOfPosition(node.getStart()).line + 1)
    }
    node.forEachChild(visit)
  }
  visit(parsed)
  return lines
}

/**
 * The console allowlist (Simon's rule, 2026-12-31): logging goes
 * through colorino, never raw console calls, so output carries one
 * format and one level filter. The server imports colorino directly;
 * the web app reaches it through its logger wrapper, whose plain
 * fallback delegate is the one place a console call may survive.
 */
const CONSOLE_ALLOWLIST: Readonly<Record<string, string>> = {
  'apps/web/src/logger.ts':
    'The web logger wrapper: its fallback delegate writes through console until the real colorino instance loads in the browser (and stays in charge where that import cannot run).',
}

const CONSOLE_METHODS: ReadonlySet<string> = new Set([
  'log',
  'info',
  'warn',
  'error',
  'debug',
  'trace',
])

function consoleCallLines(source: string): number[] {
  const parsed = ts.createSourceFile('gate.ts', source, ts.ScriptTarget.Latest, true)
  const lines: number[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const accessed = node.expression.expression
      const onConsole =
        (ts.isIdentifier(accessed) && accessed.text === 'console') ||
        (ts.isPropertyAccessExpression(accessed) && accessed.name.text === 'console')
      if (onConsole && CONSOLE_METHODS.has(node.expression.name.text)) {
        lines.push(parsed.getLineAndCharacterOfPosition(node.getStart()).line + 1)
      }
    }
    node.forEachChild(visit)
  }
  visit(parsed)
  return lines
}

/** Script sources with the 0-based line each block starts at in its file, so .vue offenders report true file lines. */
function scriptSourcesWithLineOffsets(path: string): Array<{ source: string; lineOffset: number }> {
  const text = readFileSync(path, 'utf8')
  if (!path.endsWith('.vue')) {
    return [{ source: text, lineOffset: 0 }]
  }
  const blocks: Array<{ source: string; lineOffset: number }> = []
  const pattern = /(<script[^>]*>)([\s\S]*?)<\/script>/g
  for (const match of text.matchAll(pattern)) {
    const start = match.index + (match[1] ?? '').length
    const lineOffset = text.slice(0, start).split('\n').length - 1
    blocks.push({ source: match[2] ?? '', lineOffset })
  }
  return blocks
}

describe('code idiom gate', () => {
  it('no throw outside the allowlist', () => {
    const offenders: string[] = []
    for (const path of allSourceFiles()) {
      const rel = relative(repoRoot, path)
      if (rel in THROW_ALLOWLIST) {
        continue
      }
      for (const source of scriptSources(path)) {
        for (const line of throwLines(source)) {
          offenders.push(`${rel}:${line}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('at most one exported class, interface or enum per file', () => {
    const offenders: string[] = []
    for (const path of allSourceFiles()) {
      const rel = relative(repoRoot, path)
      if (rel in DECLARATION_LIMIT_EXCEPTIONS) {
        continue
      }
      const names = scriptSources(path).flatMap((source) => exportedDeclarationNames(source))
      if (names.length > 1) {
        offenders.push(`${rel}: ${names.join(', ')}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('no forEach call in sources: iteration is for...of', () => {
    const offenders: string[] = []
    for (const path of allSourceFiles()) {
      const rel = relative(repoRoot, path)
      for (const { source, lineOffset } of scriptSourcesWithLineOffsets(path)) {
        for (const line of forEachCallLines(source)) {
          offenders.push(`${rel}:${lineOffset + line}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('no raw console.* calls in sources: logging goes through colorino', () => {
    const offenders: string[] = []
    for (const path of allSourceFiles()) {
      const rel = relative(repoRoot, path)
      if (rel in CONSOLE_ALLOWLIST) {
        continue
      }
      for (const { source, lineOffset } of scriptSourcesWithLineOffsets(path)) {
        for (const line of consoleCallLines(source)) {
          offenders.push(`${rel}:${lineOffset + line}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('the console allowlist names only files that still call console', () => {
    // Same stale-entry guard as the throw allowlist: when the wrapper
    // loses its last console call, its entry has to go too.
    for (const rel of Object.keys(CONSOLE_ALLOWLIST)) {
      const path = join(repoRoot, rel)
      const found = scriptSources(path).flatMap((source) => consoleCallLines(source))
      expect(found.length, `${rel} is allowlisted but no longer calls console`).toBeGreaterThan(0)
    }
  })

  it('the allowlist names only files that still throw', () => {
    // A stale entry would quietly widen the gate; when an allowlisted
    // file loses its last throw, its entry has to go too.
    for (const rel of Object.keys(THROW_ALLOWLIST)) {
      const path = join(repoRoot, rel)
      const found = scriptSources(path).flatMap((source) => throwLines(source))
      expect(found.length, `${rel} is allowlisted but no longer throws`).toBeGreaterThan(0)
    }
  })
})
