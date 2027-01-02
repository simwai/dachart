import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const serverDir = join(repoRoot, 'apps/server')

/**
 * CCXT proxy-agent guard: CCXT 4.5.98 declares neither http-proxy-agent
 * nor https-proxy-agent in any dependency field of its manifest. Its
 * Exchange.loadProxyModules() loads both by module name through a
 * dynamic import as soon as a proxy is configured, and throws
 * NotSupported when they cannot be resolved. The server passes
 * httpsProxy (from the HTTPS_PROXY environment variable) into every
 * CCXT adapter, so on any host whose egress goes through a proxy —
 * this VM included — every CCXT call failed until the consuming
 * workspace declared the pair itself (found 2027-01-02 during the
 * Kraken Futures streaming smokes, where the module had been copied
 * into node_modules by hand). Production has direct egress and never
 * noticed. These tests fail the suite if the declaration or the
 * installed resolution ever disappears again.
 */

const PROXY_AGENTS = [
  { name: 'http-proxy-agent', exportName: 'HttpProxyAgent' },
  { name: 'https-proxy-agent', exportName: 'HttpsProxyAgent' },
] as const

const serverManifest = JSON.parse(readFileSync(join(serverDir, 'package.json'), 'utf8')) as {
  dependencies: Record<string, string>
}

describe('ccxt proxy-agent dependencies', () => {
  it('are declared as exact pins in the server workspace dependencies', () => {
    for (const agent of PROXY_AGENTS) {
      const declared = serverManifest.dependencies[agent.name]
      expect(declared, `${agent.name} must be a server dependency`).toBeDefined()
      // Exact pin, no range: the pair is part of the runtime contract
      // with the pinned CCXT version, not a floating convenience.
      expect(declared).toMatch(/^\d+\.\d+\.\d+$/)
    }
  })

  it('are locked in pnpm-lock.yaml at the declared versions', () => {
    const lockfile = readFileSync(join(repoRoot, 'pnpm-lock.yaml'), 'utf8')
    for (const agent of PROXY_AGENTS) {
      const declared = serverManifest.dependencies[agent.name]
      expect(
        lockfile.includes(`${agent.name}@${declared}`),
        `pnpm-lock.yaml must resolve ${agent.name}@${declared}`,
      ).toBe(true)
    }
  })

  it('resolve from inside the ccxt module, the way loadProxyModules loads them', () => {
    // Anchor resolution at the ccxt package the server installed:
    // CCXT's dynamic import resolves from its own module location, so
    // the pair must be reachable from there, not just from our code.
    const ccxtRequire = createRequire(join(serverDir, 'node_modules', 'ccxt', 'package.json'))
    for (const agent of PROXY_AGENTS) {
      const loaded = ccxtRequire(agent.name) as Record<string, unknown>
      expect(typeof loaded[agent.exportName], `${agent.name} must export ${agent.exportName}`).toBe(
        'function',
      )
      const installed = ccxtRequire(`${agent.name}/package.json`) as { version: string }
      expect(installed.version).toBe(serverManifest.dependencies[agent.name])
    }
  })
})
