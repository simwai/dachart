import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Dependency classification gate: every workspace manifest must declare
 * what its code actually imports, in the section that matches how the
 * code ships.
 *
 * - Production source (apps/*\/src, packages/*\/src) may only import
 *   packages listed in that workspace's `dependencies`. A runtime
 *   library hiding in devDependencies breaks production installs that
 *   omit dev deps (the Dockerfile's `pnpm install --prod` stage), and
 *   an undeclared import only works by hoisting accident.
 * - Anything a workspace's files import at all (tests, scripts,
 *   configs) must be declared in one of the two sections.
 * - A `dependencies` entry must be imported by production source; a
 *   `devDependencies` entry must be imported by non-production files or
 *   be tooling the package's scripts/configs actually invoke. Dead
 *   declarations are how the root manifest ended up carrying runtime
 *   libraries nobody could account for (Simon, 2027-01-02).
 *
 * Tooling evidence is gathered from the manifest text itself (scripts,
 * lint-staged, hooks), the package's config files, and @types/*
 * packages whose base package is imported. The few entries that are
 * loaded without an import specifier are listed in EXCEPTIONS with
 * their reason; keep that list short and honest.
 */

interface Workspace {
  readonly label: string
  readonly dir: string
  readonly manifestPath: string
}

const WORKSPACES: readonly Workspace[] = [
  { label: 'root', dir: repoRoot, manifestPath: join(repoRoot, 'package.json') },
  {
    label: 'apps/server',
    dir: join(repoRoot, 'apps/server'),
    manifestPath: join(repoRoot, 'apps/server/package.json'),
  },
  {
    label: 'apps/web',
    dir: join(repoRoot, 'apps/web'),
    manifestPath: join(repoRoot, 'apps/web/package.json'),
  },
  {
    label: 'packages/shared',
    dir: join(repoRoot, 'packages/shared'),
    manifestPath: join(repoRoot, 'packages/shared/package.json'),
  },
]

// Entries with no import specifier in the owning package, and why they
// are nevertheless correct where they stand:
// - apps/server better-sqlite3: TypeORM loads the driver by its name
//   string (`type: 'better-sqlite3'` in src/db/client.ts and
//   src/paper/paper-db.ts) at runtime; there is no import to scan for.
// - apps/web tailwindcss: imported only as a CSS `@import 'tailwindcss'`
//   in src/styles.css and compiled away at build time by
//   @tailwindcss/vite; it ships no runtime code, so devDependencies is
//   the right section despite the src/ location of the stylesheet.
// - @swc/core (server, shared): peer dependency of @swc/cli; the swc
//   build binary cannot run without it, and pnpm does not auto-install
//   peers, so it is declared explicitly next to the CLI.
// - apps/server http-proxy-agent / https-proxy-agent: CCXT 4.5.98
//   declares neither package anywhere in its manifest; its
//   Exchange.loadProxyModules() loads both by module name through a
//   dynamic import the moment a proxy is configured (the server passes
//   httpsProxy from the environment into every CCXT adapter), and
//   throws NotSupported when they are absent. Like better-sqlite3
//   above, the consuming workspace has to declare what the library
//   loads by name; tests/ccxt-proxy-agent-deps.test.ts guards the pair.
const EXCEPTIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  'apps/server': new Set(['better-sqlite3', '@swc/core', 'http-proxy-agent', 'https-proxy-agent']),
  'apps/web': new Set(['tailwindcss']),
  'packages/shared': new Set(['@swc/core']),
}

// Packages whose invoked binary does not carry the package name:
// the build scripts call `swc`, which is @swc/cli's binary.
const BIN_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '@swc/cli': ['swc'],
}

const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/g,
  /import\s*['"]([^'"]+)['"]/g,
  /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
]

function packageNameOf(specifier: string): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:'))
    return undefined
  if (specifier.includes(' ')) return undefined
  if (specifier.startsWith('@')) return specifier.split('/').slice(0, 2).join('/')
  return specifier.split('/')[0]
}

function* walk(dir: string, skipDirs: ReadonlySet<string> = new Set()): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === 'dist-server' ||
      entry.startsWith('.')
    )
      continue
    if (skipDirs.has(entry)) continue
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) yield* walk(path, skipDirs)
    else yield path
  }
}

function isProductionFile(ws: Workspace, path: string): boolean {
  const rel = relative(ws.dir, path)
  return rel.startsWith('src/') || rel.startsWith('src\\')
}

function isTestFile(path: string): boolean {
  return /(^|\/)(tests?|__tests__)\//.test(path) || /\.test\.[tj]s$/.test(path)
}

interface Usage {
  readonly prod: Set<string>
  readonly nonProd: Set<string>
}

function collectUsage(ws: Workspace): Usage {
  const prod = new Set<string>()
  const nonProd = new Set<string>()
  // The root package owns only the root-level files; the workspace
  // members under apps/ and packages/ audit themselves.
  const skip = ws.label === 'root' ? new Set(['apps', 'packages']) : new Set<string>()
  for (const path of walk(ws.dir, skip)) {
    if (!/\.(ts|mts|cts|js|mjs|cjs|vue)$/.test(path)) continue
    if (relative(repoRoot, path).startsWith('..')) continue
    // This gate's own prose quotes import syntax in its comments; it
    // must not audit itself.
    if (path.endsWith('tests/dependency-classification.test.ts')) continue
    const text = readFileSync(path, 'utf8')
    const target = isProductionFile(ws, path) && !isTestFile(path) ? prod : nonProd
    for (const pattern of SPECIFIER_PATTERNS) {
      pattern.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = pattern.exec(text)) !== null) {
        const name = packageNameOf(match[1] ?? '')
        if (name !== undefined) target.add(name)
      }
    }
  }
  return { prod, nonProd }
}

function toolingEvidence(ws: Workspace): string {
  // The manifest minus its dependency sections: scripts, lint-staged
  // and hook wiring are evidence that a tool is invoked; the mere
  // presence of a name in the dependency lists proves nothing.
  const manifest = JSON.parse(readFileSync(ws.manifestPath, 'utf8')) as Record<string, unknown>
  delete manifest.dependencies
  delete manifest.devDependencies
  const chunks: string[] = [JSON.stringify(manifest)]
  for (const entry of readdirSync(ws.dir)) {
    if (
      /config\.(ts|mts|mjs|js)$/.test(entry) ||
      /^tsconfig.*\.json$/.test(entry) ||
      entry === '.huskyrc.json'
    ) {
      const path = join(ws.dir, entry)
      if (statSync(path).isFile()) chunks.push(readFileSync(path, 'utf8'))
    }
  }
  // Root tooling also speaks for the workspaces it orchestrates: the
  // root scripts run the workspace typechecks and builds, and the root
  // tsconfig.base.json carries the shared compiler settings.
  if (ws.label !== 'root') {
    const rootManifest = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >
    delete rootManifest.dependencies
    delete rootManifest.devDependencies
    chunks.push(JSON.stringify(rootManifest))
    const base = join(repoRoot, 'tsconfig.base.json')
    if (existsSync(base)) chunks.push(readFileSync(base, 'utf8'))
  }
  return chunks.join('\n')
}

interface Manifest {
  readonly dependencies: Readonly<Record<string, string>>
  readonly devDependencies: Readonly<Record<string, string>>
}

function readManifest(ws: Workspace): Manifest {
  const raw = JSON.parse(readFileSync(ws.manifestPath, 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  return { dependencies: raw.dependencies ?? {}, devDependencies: raw.devDependencies ?? {} }
}

describe('dependency classification', () => {
  for (const ws of WORKSPACES) {
    it(`${ws.label}: production imports live in dependencies, everything imported is declared, nothing declared is dead`, () => {
      const manifest = readManifest(ws)
      const usage = collectUsage(ws)
      const evidence = toolingEvidence(ws)
      const exceptions = EXCEPTIONS[ws.label] ?? new Set<string>()
      const deps = new Set(Object.keys(manifest.dependencies))
      const devDeps = new Set(Object.keys(manifest.devDependencies))
      const declared = new Set([...deps, ...devDeps])
      const imported = new Set([...usage.prod, ...usage.nonProd])
      const problems: string[] = []

      // (a) Production source imports: must be in `dependencies`.
      for (const name of usage.prod) {
        if (name.startsWith('@dachart/')) continue
        if (exceptions.has(name)) continue
        if (!deps.has(name)) {
          problems.push(
            `${name}: imported by production source but ${devDeps.has(name) ? 'only in devDependencies' : 'not declared at all'}`,
          )
        }
      }

      // (a') Any import in the workspace's own files must be declared
      // in one of the two sections — hoisting is not a declaration.
      for (const name of imported) {
        if (name.startsWith('@dachart/')) continue
        if (!declared.has(name))
          problems.push(`${name}: imported by this package's files but not declared`)
      }

      // (b) Declared entries must earn their place: a dependency must
      // be imported by production source; a devDependency must be
      // imported by non-production files or be invoked tooling.
      for (const name of deps) {
        if (name.startsWith('@dachart/')) continue
        if (exceptions.has(name)) continue
        if (!usage.prod.has(name))
          problems.push(`${name}: in dependencies but never imported by production source`)
      }
      for (const name of devDeps) {
        if (name.startsWith('@dachart/')) continue
        if (exceptions.has(name)) continue
        if (usage.nonProd.has(name) || usage.prod.has(name)) continue
        if (evidence.includes(name)) continue
        if (
          (BIN_ALIASES[name] ?? []).some((bin) =>
            new RegExp(`(^|[\\s"'])${bin}([\\s"']|$)`).test(evidence),
          )
        )
          continue
        // @types/<base> is used when <base> is imported or itself
        // tooling (e.g. @types/node backs every tsconfig in the repo).
        if (name.startsWith('@types/')) {
          const base = name.slice('@types/'.length)
          if (imported.has(base) || base === 'node') continue
        }
        // typescript is the compiler behind tsc / vue-tsc / swc-based
        // typechecks even where no file imports it by name.
        if (name === 'typescript' && (evidence.includes('tsc') || evidence.includes('typescript')))
          continue
        problems.push(
          `${name}: in devDependencies but not imported by this package's files and not referenced as tooling`,
        )
      }

      expect(problems).toEqual([])
    })
  }
})
