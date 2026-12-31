import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Workspace boundary gate: the two apps never import each other, and
 * the shared package never imports an app. @dachart/shared is the only
 * package both apps may depend on, so a cross-app import is an
 * architecture break, not a style issue — it fails here instead of
 * surfacing as a runtime cycle or a server bundle with UI code in it.
 * Package-name and relative specifiers are both checked, so the rule
 * cannot be dodged by reaching across with ../ paths.
 */
const AREAS = [
  { name: '@dachart/web', root: join(repoRoot, 'apps', 'web', 'src') },
  { name: '@dachart/server', root: join(repoRoot, 'apps', 'server', 'src') },
  { name: '@dachart/shared', root: join(repoRoot, 'packages', 'shared', 'src') },
] as const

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

function importSpecifiers(path: string): string[] {
  const text = readFileSync(path, 'utf8')
  const specifiers: string[] = []
  const pattern = /(?:from|import)\s+["']([^"']+)["']/g
  for (const match of text.matchAll(pattern)) {
    specifiers.push(match[1] ?? '')
  }
  return specifiers
}

function areaOf(path: string): string | undefined {
  return AREAS.find((area) => path === area.root || path.startsWith(area.root + '/'))?.name
}

describe('package boundaries', () => {
  it('no app imports the other app, and shared imports no app', () => {
    const offenders: string[] = []
    for (const area of AREAS) {
      for (const path of sourceFiles(area.root)) {
        const rel = relative(repoRoot, path)
        for (const specifier of importSpecifiers(path)) {
          // Depending on @dachart/shared is always allowed; depending
          // on an app is allowed only from inside that same app.
          if (specifier.startsWith('@dachart/')) {
            const target = '@dachart/' + (specifier.split('/')[1] ?? '')
            if (target !== area.name && target !== '@dachart/shared') {
              offenders.push(`${rel}: imports ${specifier}`)
            }
            continue
          }
          if (specifier.startsWith('.')) {
            const resolved = normalize(join(dirname(path), specifier))
            const targetArea = areaOf(resolved)
            if (
              targetArea !== undefined &&
              targetArea !== area.name &&
              targetArea !== '@dachart/shared'
            ) {
              offenders.push(`${rel}: reaches into ${targetArea} via ${specifier}`)
            }
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
