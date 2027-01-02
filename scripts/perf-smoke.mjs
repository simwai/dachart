/**
 * DaChart performance smoke — the standing post-deploy timing check.
 *
 * Why this exists: an HTTP 200 proves a shell page was served, nothing
 * more (house rule). This script measures what a guest actually waits
 * for — app shell TTFB, first chart, the default backtest result, the
 * key API endpoints and the live candle stream — and fails the run
 * when a measurement crosses its budget. Budgets are regression
 * guards derived from the measured healthy baseline of 2027-01-02
 * (see PROTOKOLL.md in the perf-smoke documentation), not targets:
 * a FAIL means "slower than the day this protocol was written, find
 * out why before waving the deploy through".
 *
 * Run:  pnpm run smoke:perf
 * Knobs: PERF_SMOKE_BASE (default https://dachart.investomatico.com),
 *        PERF_SMOKE_SURFACE (label for the run folder, default prod),
 *        PERF_SMOKE_OUT (run-folder parent, default ./perf-smoke-runs),
 *        PERF_SMOKE_PLAYWRIGHT (path to playwright-core index.mjs),
 *        PERF_SMOKE_CHROMIUM (path to a Chromium executable).
 *
 * The script is read-only against the target: it loads the app as a
 * guest, switches one pane to the Kraken Futures 1m stream (the
 * proven live-check flow) and never submits anything.
 *
 * Proxy note: on the Muse VM the egress proxy demands preemptive
 * Basic auth on CONNECT, which Chromium will not send, so the script
 * starts a loopback CONNECT forwarder that injects it (credentials
 * come from the https_proxy environment variable at runtime and are
 * never written to disk or logs). Without a proxy env it connects
 * directly. The proxy also re-signs TLS with its own CA, which
 * Chromium does not trust, hence ignoreHTTPSErrors on the contexts;
 * certificate validation is not what this smoke measures.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env['PERF_SMOKE_BASE'] ?? 'https://dachart.investomatico.com').replace(/\/$/, '')
const SURFACE = process.env['PERF_SMOKE_SURFACE'] ?? 'prod'
const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '')
const outDir = join(process.env['PERF_SMOKE_OUT'] ?? join(repoRoot, 'perf-smoke-runs'), `${stamp}-${SURFACE}`)
mkdirSync(outDir, { recursive: true })

// Budgets. Each cites the 2027-01-02 production baseline it derives
// from (measured under a loaded shared host, so these are guards
// against regression, not aspirations).
const BUDGETS = {
  apiHealthMedianMs: 1200, // baseline median 627 ms over 5 runs
  apiCandlesMedianMs: 1800, // baseline median 962 ms total, warm cache, 500 bars
  apiSearchMedianMs: 1600, // baseline median 910 ms over 3 runs
  shellTtfbMedianMs: 1200, // baseline median 619 ms over 3 runs
  desktopTtfbMs: 1500, // baseline 671 ms
  desktopMountMs: 5000, // baseline 2140 ms
  desktopChartMs: 9000, // baseline: chart data complete inside the 7.3 s network-idle window
  desktopBacktestMs: 20000, // baseline 8927 ms (script run); contended probe still finished inside ~35 s
  phoneMountMs: 6000, // baseline 2196 ms (probe) / 1869 ms (script run)
  phoneChartMs: 10000, // baseline 2157 ms (script run); probe chart rendered inside the 3.3 s idle window
  phoneBacktestMs: 30000, // baseline 7234 ms (script run); probe was still loading history at idle
  wsFramesMin: 5, // liveness floor, not a market-activity grade: observed
  // 9 (window misaligned), 11 (anchored) and ~24 per 30 s in the active
  // Kraken live check — the rate is set by trade flow on the perp, so
  // the FAIL this guards is a dead stream (0 frames), with the
  // distinct-close count as the second signal
  wsDistinctClosesMin: 3, // baseline 5-24 distinct closes per 30 s window
}

const results = { base: BASE, surface: SURFACE, at: new Date().toISOString(), checks: [], notes: [] }
const check = (name, ok, detail) => {
  results.checks.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`)
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

// --- Loopback CONNECT forwarder (see the proxy note in the header) ---
async function startForwarder() {
  const raw = process.env['https_proxy'] ?? process.env['HTTPS_PROXY']
  if (!raw) return null
  const m = raw.match(/^http:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)/)
  if (!m) return null
  const { lookup } = await import('node:dns/promises')
  const addr = await lookup(m[3])
  const auth = Buffer.from(`${m[1]}:${m[2]}`).toString('base64')
  const server = net.createServer((client) => {
    let buf = Buffer.alloc(0)
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk])
      const idx = buf.indexOf('\r\n\r\n')
      if (idx === -1) return
      client.off('data', onData)
      const firstLine = buf.subarray(0, idx).toString('latin1').split('\r\n')[0]
      const cm = firstLine.match(/^CONNECT\s+(\S+)\s+HTTP\/1\.1/i)
      if (!cm) {
        client.end('HTTP/1.1 405 Method Not Allowed\r\n\r\n')
        return
      }
      const target = cm[1]
      const rest = buf.subarray(idx + 4)
      const upstream = net.connect(Number(m[4]), addr.address, () => {
        upstream.write(
          `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nProxy-Authorization: Basic ${auth}\r\nProxy-Connection: Keep-Alive\r\n\r\n`,
        )
      })
      let ubuf = Buffer.alloc(0)
      const onUData = (uchunk) => {
        ubuf = Buffer.concat([ubuf, uchunk])
        const uidx = ubuf.indexOf('\r\n\r\n')
        if (uidx === -1) return
        upstream.off('data', onUData)
        const uhead = ubuf.subarray(0, uidx).toString('latin1')
        const urest = ubuf.subarray(uidx + 4)
        if (!/ 200 /.test(uhead.split('\r\n')[0])) {
          client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
          upstream.destroy()
          return
        }
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        if (urest.length) client.write(urest)
        if (rest.length) upstream.write(rest)
        client.pipe(upstream)
        upstream.pipe(client)
      }
      upstream.on('data', onUData)
      upstream.on('error', () => client.destroy())
      client.on('error', () => upstream.destroy())
    }
    client.on('data', onData)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, port: server.address().port }
}

// --- API timings via curl (curl honours the proxy env itself) ---
async function timeUrl(url, runs) {
  const out = []
  for (let i = 0; i < runs; i++) {
    try {
      const { stdout } = await execFileP(
        'curl',
        ['-s', '-o', '/dev/null', '-w', '%{time_starttransfer} %{time_total} %{http_code}', url],
        { timeout: 60000 },
      )
      const [ttfb, total, code] = stdout.trim().split(' ')
      out.push({ ttfbMs: Math.round(Number(ttfb) * 1000), totalMs: Math.round(Number(total) * 1000), status: Number(code) })
    } catch {
      out.push({ ttfbMs: -1, totalMs: -1, status: 0 })
    }
  }
  return out
}

async function apiChecks() {
  const health = await timeUrl(`${BASE}/api/v1/health`, 5)
  const healthMedian = median(health.map((r) => r.totalMs))
  check('api-health', health.every((r) => r.status === 200) && healthMedian <= BUDGETS.apiHealthMedianMs,
    `median ${healthMedian} ms of ${health.map((r) => r.totalMs).join('/')} (budget ${BUDGETS.apiHealthMedianMs})`)

  const candlesUrl = `${BASE}/api/v1/candles/crypto?symbolId=BTC%2FUSDT%3AUSDT&timeframe=1h&limit=500&source=binance`
  const cold = await timeUrl(candlesUrl, 1)
  const warm = await timeUrl(candlesUrl, 3)
  const warmMedian = median(warm.map((r) => r.totalMs))
  check('api-candles-binance-500', warm.every((r) => r.status === 200) && warmMedian <= BUDGETS.apiCandlesMedianMs,
    `warm median ${warmMedian} ms of ${warm.map((r) => r.totalMs).join('/')} (budget ${BUDGETS.apiCandlesMedianMs}); cold first hit ${cold[0].totalMs} ms (info only, upstream fetch)`)
  results.notes.push(`candles cold hit: ${JSON.stringify(cold[0])}`)

  const search = await timeUrl(`${BASE}/api/v1/symbols/search?q=BTC`, 3)
  const searchMedian = median(search.map((r) => r.totalMs))
  check('api-symbol-search', search.every((r) => r.status === 200) && searchMedian <= BUDGETS.apiSearchMedianMs,
    `median ${searchMedian} ms of ${search.map((r) => r.totalMs).join('/')} (budget ${BUDGETS.apiSearchMedianMs})`)

  const shell = await timeUrl(`${BASE}/app/`, 3)
  const shellMedian = median(shell.map((r) => r.ttfbMs))
  check('app-shell-ttfb', shell.every((r) => r.status === 200) && shellMedian <= BUDGETS.shellTtfbMedianMs,
    `median TTFB ${shellMedian} ms of ${shell.map((r) => r.ttfbMs).join('/')} (budget ${BUDGETS.shellTtfbMedianMs})`)
}

// --- Browser resolution (playwright-core + a Chromium build) ---
async function loadPlaywright() {
  const candidates = [
    process.env['PERF_SMOKE_PLAYWRIGHT'],
    join(repoRoot, '..', 'mcp', 'node_modules', 'playwright-core', 'index.mjs'),
    join(homedir(), 'workspace', 'tv-clone', 'mcp', 'node_modules', 'playwright-core', 'index.mjs'),
  ].filter(Boolean)
  for (const c of candidates) {
    if (existsSync(c)) return import(c)
  }
  return import('playwright-core')
}

function findChromium() {
  if (process.env['PERF_SMOKE_CHROMIUM']) return process.env['PERF_SMOKE_CHROMIUM']
  const cache = join(homedir(), '.cache', 'ms-playwright')
  if (!existsSync(cache)) return undefined
  const builds = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
  for (const b of builds) {
    const p = join(cache, b, 'chrome-linux64', 'chrome')
    if (existsSync(p)) return p
    const p2 = join(cache, b, 'chrome-linux', 'chrome')
    if (existsSync(p2)) return p2
  }
  return undefined
}

// --- One guest load, measured: TTFB, mount, chart settle, backtest ---
async function measureLoad(browser, proxyPort, name, contextOpts, budgets) {
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    ...(proxyPort ? {} : {}),
    ...contextOpts,
  })
  const page = await ctx.newPage()
  const pageErrors = []
  const candleResponses = []
  // The stream listener must be attached before navigation: the app
  // opens its socket once at startup and later subscriptions reuse
  // it, so a listener attached after load sees nothing (first
  // baseline run: 0 frames in 30 s while the stream was healthy).
  const stream = { frames: [], errors: [], sent: [] }
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => stream.sent.push(String(f.payload)))
    ws.on('framereceived', (f) => {
      try {
        const msg = JSON.parse(String(f.payload))
        if (msg && msg.type === 'candle' && msg.candle) stream.frames.push({ close: msg.candle.close })
        if (msg && msg.type === 'error') stream.errors.push(String(msg.detail).slice(0, 120))
      } catch { /* not JSON */ }
    })
  })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)))
  page.on('response', (r) => {
    if (r.url().includes('/api/v1/candles/')) candleResponses.push({ url: r.url().slice(0, 120), status: r.status() })
  })
  const t0 = Date.now()
  const resp = await page.goto(`${BASE}/app/`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0]
    return n ? { ttfb: Math.round(n.responseStart), domContentLoaded: Math.round(n.domContentLoadedEventEnd) } : null
  }).catch(() => null)
  await page.waitForFunction(
    () => { const a = document.querySelector('#app'); return a && a.children.length > 0 },
    null, { timeout: 60000 },
  ).catch(() => {})
  const tMount = Date.now() - t0
  // Chart settle: a canvas exists and at least one candles call answered 200
  let tChart = -1
  const chartDeadline = Date.now() + 60000
  while (Date.now() < chartDeadline) {
    const hasCanvas = await page.evaluate(() => document.querySelectorAll('canvas').length > 0).catch(() => false)
    if (hasCanvas && candleResponses.some((r) => r.status === 200)) { tChart = Date.now() - t0; break }
    await page.waitForTimeout(250)
  }
  // Backtest settle: the tester header shows a non-zero trade count
  let tBacktest = -1
  try {
    await page.waitForFunction(
      () => /All · [1-9]\d* trades/.test(document.body.innerText),
      null, { timeout: budgets.backtestMs * 2 },
    )
    tBacktest = Date.now() - t0
  } catch { /* stays -1: FAIL below */ }
  await page.screenshot({ path: join(outDir, `${name}.png`), fullPage: false })
  check(`${name}-http`, resp !== null && resp.status() === 200, `status ${resp ? resp.status() : 'none'}`)
  if (budgets.ttfbMs) check(`${name}-ttfb`, nav !== null && nav.ttfb <= budgets.ttfbMs, `${nav ? nav.ttfb : -1} ms (budget ${budgets.ttfbMs})`)
  check(`${name}-mount`, tMount <= budgets.mountMs, `${tMount} ms (budget ${budgets.mountMs})`)
  check(`${name}-chart-settle`, tChart !== -1 && tChart <= budgets.chartMs, `${tChart} ms (budget ${budgets.chartMs}); candle calls: ${candleResponses.map((r) => r.status).join('/') || 'none'}`)
  check(`${name}-backtest-result`, tBacktest !== -1 && tBacktest <= budgets.backtestMs, `${tBacktest} ms (budget ${budgets.backtestMs})`)
  check(`${name}-page-errors`, pageErrors.length === 0, pageErrors.join(' ;; ') || 'none')
  return { page, ctx, t0, stream }
}

// --- Live stream phase: Kraken Futures BTC perp, 1m, 30 s window ---
async function streamCheck(page, stream) {
  const { frames, errors } = stream
  await page.locator('[data-testid="pane-symbol"]').first().click()
  await page.waitForSelector('[data-testid="symbol-search-input"]', { timeout: 15000 })
  await page.locator('[data-testid="symbol-search-input"]').fill('BTC/USD:USD')
  await page.waitForTimeout(2500)
  const hit = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('[data-testid^="symbol-result-"]')]
    const el = btns.find((b) => /kraken futures/i.test(b.innerText || ''))
    return el ? el.getAttribute('data-testid') : null
  })
  if (!hit) {
    check('ws-stream-kraken-1m', false, 'no Kraken Futures hit in symbol search')
    return
  }
  await page.locator(`[data-testid="${hit}"]`).first().click()
  await page.waitForTimeout(2000)
  const tfBtn = page.locator('[data-testid="pane-timeframe"]').first()
  if ((await tfBtn.count()) > 0) {
    await tfBtn.click()
    await page.waitForTimeout(800)
    const opt = page.locator('[data-testid="pane-timeframe-option-1m"]').first()
    if ((await opt.count()) > 0) await opt.click()
  }
  // Anchor the window on the subscription itself, not on the click:
  // the switch first unsubscribes the old symbol and loads REST
  // history, and a window opened on wall-clock hope undercounts the
  // stream (second baseline run: 9 frames with the window misaligned,
  // against ~24 per 30 s in the anchored Kraken live check).
  const subDeadline = Date.now() + 30000
  while (Date.now() < subDeadline && !stream.sent.some((p) => p.includes('krakenfutures') && p.includes('subscribe'))) {
    await page.waitForTimeout(250)
  }
  if (!stream.sent.some((p) => p.includes('krakenfutures'))) {
    check('ws-stream-kraken-1m', false, 'krakenfutures subscribe frame never sent')
    return
  }
  const before = frames.length
  await page.waitForTimeout(30000)
  const window = frames.slice(before)
  const distinct = new Set(window.map((f) => f.close)).size
  check('ws-stream-kraken-1m',
    window.length >= BUDGETS.wsFramesMin && distinct >= BUDGETS.wsDistinctClosesMin && errors.length === 0,
    `${window.length} frames / 30 s (min ${BUDGETS.wsFramesMin}), ${distinct} distinct closes (min ${BUDGETS.wsDistinctClosesMin}), ${errors.length} error frames`)
  await page.screenshot({ path: join(outDir, 'desktop-stream.png'), fullPage: false })
}

async function main() {
  await apiChecks()
  const fwd = await startForwarder()
  const { chromium } = await loadPlaywright()
  const launchOpts = {
    executablePath: findChromium(),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  }
  if (fwd) launchOpts.proxy = { server: `http://127.0.0.1:${fwd.port}` }
  const browser = await chromium.launch(launchOpts)
  try {
    const desktop = await measureLoad(browser, fwd ? fwd.port : null, 'desktop',
      { viewport: { width: 1440, height: 900 }, locale: 'en-US' },
      { ttfbMs: BUDGETS.desktopTtfbMs, mountMs: BUDGETS.desktopMountMs, chartMs: BUDGETS.desktopChartMs, backtestMs: BUDGETS.desktopBacktestMs })
    await streamCheck(desktop.page, desktop.stream)
    await desktop.ctx.close()
    const phone = await measureLoad(browser, fwd ? fwd.port : null, 'phone',
      { viewport: { width: 390, height: 844 }, locale: 'en-US', isMobile: true, hasTouch: true },
      { mountMs: BUDGETS.phoneMountMs, chartMs: BUDGETS.phoneChartMs, backtestMs: BUDGETS.phoneBacktestMs })
    await phone.ctx.close()
  } finally {
    await browser.close()
    if (fwd) fwd.server.close()
  }
  const failed = results.checks.filter((c) => !c.ok)
  results.verdict = failed.length === 0 ? 'PASS' : 'FAIL'
  results.failedChecks = failed.map((c) => c.name)
  writeFileSync(join(outDir, 'results.json'), JSON.stringify(results, null, 2))
  const lines = [
    `# Perf smoke — ${SURFACE} — ${results.at}`,
    '',
    `Base: ${BASE}`,
    `Verdict: **${results.verdict}** (${results.checks.length - failed.length}/${results.checks.length} checks passed)`,
    '',
    '| Check | Verdict | Detail |',
    '|---|---|---|',
    ...results.checks.map((c) => `| ${c.name} | ${c.ok ? 'PASS' : 'FAIL'} | ${c.detail} |`),
    '',
    ...results.notes.map((n) => `- Note: ${n}`),
    '',
    'Screenshots: desktop.png, desktop-stream.png, phone.png in this folder.',
    'Budgets and their baseline derivation: see the perf-smoke PROTOKOLL.md.',
  ]
  writeFileSync(join(outDir, 'REPORT.md'), lines.join('\n') + '\n')
  console.log(`\nVerdict: ${results.verdict} — run folder: ${outDir}`)
  process.exit(failed.length === 0 ? 0 : 1)
}

await main()
