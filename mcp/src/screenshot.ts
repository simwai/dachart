import { randomBytes } from "node:crypto"
import { access, mkdir, readdir, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { chromium } from "playwright-core"
import { from } from "super-result"
import { z } from "zod"

import { DaChartApiError } from "./api-client.js"

export interface ScreenshotConfig {
  readonly apiBaseUrl: string
  readonly apiToken: string
  readonly webBaseUrl: string
}

export interface ScreenshotRequest {
  readonly layoutId: string
  readonly viewport: "desktop" | "phone"
  readonly filename?: string | undefined
}

export interface ScreenshotResult {
  readonly path: string
  readonly width: number
  readonly height: number
  readonly layoutName: string
  readonly viewport: "desktop" | "phone"
}

const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 412, height: 915 },
} as const

const REFRESH_COOKIE_NAME = "dachart_refresh"
const REFRESH_COOKIE_PATH = "/api/v1/auth"

const layoutListResponseSchema = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string(), state: z.unknown() })),
})

const authResponseSchema = z.object({ accessToken: z.string() })

const createdLayoutSchema = z.object({ id: z.string() })

const drawingsResponseSchema = z.object({ drawings: z.array(z.unknown()) })

const problemBodySchema = z.object({
  title: z.string().optional(),
  detail: z.string().optional(),
})

// Mirrors the API client's contract: a failed call surfaces the
// problem title and detail, never a raw body or a stack.
async function apiJson(
  config: ScreenshotConfig,
  method: string,
  pathName: string,
  options: { readonly token?: string; readonly body?: unknown },
): Promise<{ readonly data: unknown; readonly response: Response }> {
  const fetched = await from(
    fetch(`${config.apiBaseUrl}${pathName}`, {
      method,
      headers: {
        ...(options.token === undefined
          ? {}
          : { authorization: `Bearer ${options.token}` }),
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  )
  if (!fetched.ok) {
    throw new DaChartApiError(
      0,
      `DaChart API unreachable at ${config.apiBaseUrl}: ${fetched.error.message}`,
    )
  }
  const response = fetched.value
  const text = await from(response.text())
  const rawText = text.ok ? text.value : ""
  if (!response.ok) {
    const parsed = problemBodySchema.safeParse(parseJson(rawText))
    if (parsed.success && (parsed.data.detail ?? parsed.data.title)) {
      throw new DaChartApiError(
        response.status,
        `${parsed.data.title ?? "Request failed"}: ${parsed.data.detail ?? ""}`.trim(),
      )
    }
    throw new DaChartApiError(response.status, `DaChart API answered HTTP ${response.status}.`)
  }
  return { data: rawText === "" ? undefined : parseJson(rawText), response }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function countStudies(state: unknown): number {
  if (typeof state !== "object" || state === null || !("panes" in state)) {
    return 0
  }
  const panes = state.panes
  if (!Array.isArray(panes)) {
    return 0
  }
  let count = 0
  for (const pane of panes) {
    if (typeof pane === "object" && pane !== null && "studies" in pane) {
      const studies = pane.studies
      if (Array.isArray(studies)) {
        count += studies.length
      }
    }
  }
  return count
}

interface ThrowawaySession {
  readonly accessToken: string
  readonly refreshToken: string
}

// The web UI only speaks session auth, and the layouts and candle
// reads behind it reject the API token, so a screenshot renders a
// throwaway account instead: the layout (state and drawings) is
// copied into it through the session routes, rendered, and the copy
// is deleted again. The account row stays behind, like the audit
// accounts the UI test passes leave; it holds no layouts.
async function openThrowawaySession(config: ScreenshotConfig): Promise<ThrowawaySession> {
  const email = `screenshot-${Date.now()}@example.invalid`
  const password = randomBytes(24).toString("base64url")
  const { data, response } = await apiJson(config, "POST", "/api/v1/auth/register", {
    body: { email, password },
  })
  const auth = authResponseSchema.safeParse(data)
  if (!auth.success) {
    throw new DaChartApiError(0, "DaChart API answered the registration with an unexpected body.")
  }
  const cookie = response.headers
    .getSetCookie()
    .find((entry) => entry.startsWith(`${REFRESH_COOKIE_NAME}=`))
  const refreshToken = cookie
    ?.slice(REFRESH_COOKIE_NAME.length + 1)
    .split(";")[0]
    ?.trim()
  if (refreshToken === undefined || refreshToken === "") {
    throw new DaChartApiError(0, "DaChart API did not set a refresh cookie for the screenshot session.")
  }
  return { accessToken: auth.data.accessToken, refreshToken }
}

async function cloneLayout(
  config: ScreenshotConfig,
  session: ThrowawaySession,
  source: { readonly layoutId: string; readonly name: string; readonly state: unknown },
): Promise<string> {
  const created = await apiJson(config, "POST", "/api/v1/layouts", {
    token: session.accessToken,
    body: { name: `${source.name} (screenshot)`.slice(0, 60), state: source.state },
  })
  const parsed = createdLayoutSchema.safeParse(created.data)
  if (!parsed.success) {
    throw new DaChartApiError(0, "DaChart API answered the layout copy with an unexpected body.")
  }
  const cloneId = parsed.data.id
  const drawings = await from(
    apiJson(config, "GET", `/api/v1/layouts/${encodeURIComponent(source.layoutId)}/drawings`, {
      token: config.apiToken,
    }),
  )
  if (drawings.ok) {
    const parsedDrawings = drawingsResponseSchema.safeParse(drawings.value.data)
    if (parsedDrawings.success && parsedDrawings.data.drawings.length > 0) {
      await apiJson(config, "PUT", `/api/v1/layouts/${encodeURIComponent(cloneId)}/drawings`, {
        token: session.accessToken,
        body: { drawings: parsedDrawings.data.drawings },
      })
    }
  }
  return cloneId
}

async function closeThrowawaySession(
  config: ScreenshotConfig,
  session: ThrowawaySession,
  cloneId: string,
): Promise<void> {
  // Cleanup is best-effort by design: a leftover empty account or a
  // stray copied layout must never fail a screenshot that already
  // succeeded, so both calls swallow their outcome.
  await from(
    apiJson(config, "DELETE", `/api/v1/layouts/${encodeURIComponent(cloneId)}`, {
      token: session.accessToken,
    }),
  )
  await from(
    fetch(`${config.apiBaseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { cookie: `${REFRESH_COOKIE_NAME}=${session.refreshToken}` },
    }),
  )
}

// The browser is the Playwright build already cached on this machine;
// playwright-core is pointed at it explicitly so no browser download
// ever happens from a tool call.
async function resolveChromiumExecutable(): Promise<string> {
  const cacheDir = path.join(homedir(), ".cache", "ms-playwright")
  const listed = await from(readdir(cacheDir))
  if (!listed.ok) {
    throw new Error(`No Playwright browser cache at ${cacheDir}: ${listed.error.message}`)
  }
  const candidates: { readonly dir: string; readonly relative: string }[] = []
  for (const entry of listed.value) {
    if (entry.startsWith("chromium_headless_shell-")) {
      candidates.push({
        dir: entry,
        relative: path.join("chrome-headless-shell-linux64", "chrome-headless-shell"),
      })
    } else if (entry.startsWith("chromium-")) {
      candidates.push({ dir: entry, relative: path.join("chrome-linux64", "chrome") })
      candidates.push({ dir: entry, relative: path.join("chrome-linux", "chrome") })
    }
  }
  candidates.sort((a, b) => b.dir.localeCompare(a.dir, undefined, { numeric: true }))
  for (const candidate of candidates) {
    const executable = path.join(cacheDir, candidate.dir, candidate.relative)
    const present = await from(access(executable))
    if (present.ok) {
      return executable
    }
  }
  throw new Error(`No cached Chromium build found under ${cacheDir}.`)
}

// A chart counts as painted when one of its canvases holds more than
// a handful of distinct sampled colours: an unpainted chart is a
// uniform background fill, while grid, axes and candles break the
// sample into many values. Every visible pane must qualify. The
// checks are IIFE expression strings on purpose: waitForFunction
// polls the value the string evaluates to, and an IIFE's value is the
// boolean itself, never the function object.
const PAINTED_CHECK = `(() => {
  const panes = [...document.querySelectorAll('[data-testid^="chart-pane-"]')].filter(
    (el) => el.getClientRects().length > 0,
  )
  if (panes.length === 0) {
    return false
  }
  const probe = document.createElement("canvas")
  probe.width = 48
  probe.height = 48
  const context = probe.getContext("2d")
  if (!context) {
    return false
  }
  return panes.every((pane) => {
    const canvases = [...pane.querySelectorAll("canvas")]
    return canvases.some((canvas) => {
      if (canvas.width === 0 || canvas.height === 0) {
        return false
      }
      context.clearRect(0, 0, 48, 48)
      context.drawImage(canvas, 0, 0, 48, 48)
      const data = context.getImageData(0, 0, 48, 48).data
      const colours = new Set()
      for (let index = 0; index < data.length; index += 16) {
        colours.add(
          String(data[index]) + "," + String(data[index + 1]) + "," + String(data[index + 2]),
        )
        if (colours.size > 12) {
          return true
        }
      }
      return false
    })
  })
})()`

const STUDY_RENDERED_CHECK = `(() =>
  document.querySelectorAll('[data-testid^="study-legend-"], [data-testid="sub-pane-chart"]')
    .length > 0)()`

async function renderLayout(
  config: ScreenshotConfig,
  session: ThrowawaySession,
  viewport: "desktop" | "phone",
  studyCount: number,
): Promise<Buffer> {
  const executablePath = await resolveChromiumExecutable()
  const launched = await from(
    chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] }),
  )
  if (!launched.ok) {
    throw new Error(`Chromium failed to start: ${launched.error.message}`)
  }
  const browser = launched.value
  const shot = await from(
    (async (): Promise<Buffer> => {
      const context = await browser.newContext({
        viewport: VIEWPORTS[viewport],
        deviceScaleFactor: 1,
      })
      await context.addCookies([
        {
          name: REFRESH_COOKIE_NAME,
          value: session.refreshToken,
          domain: new URL(config.webBaseUrl).hostname,
          path: REFRESH_COOKIE_PATH,
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
      ])
      const page = await context.newPage()
      await page.goto(`${config.webBaseUrl}/`, { waitUntil: "load", timeout: 30_000 })
      await page.waitForSelector('[data-testid="pane-grid"]', { timeout: 30_000 })
      const candles = await from(
        page.waitForResponse(
          (response) => response.url().includes("/api/v1/candles/") && response.ok(),
          { timeout: 30_000 },
        ),
      )
      if (!candles.ok) {
        throw new Error("The chart never loaded candle data.")
      }
      await page.waitForFunction(PAINTED_CHECK, undefined, { timeout: 45_000, polling: 300 })
      if (studyCount > 0) {
        // A study that fails to run leaves a painted chart and no
        // legend; the screenshot then honestly shows that state, so
        // this wait gives studies their chance without gating on it.
        await from(
          page.waitForFunction(STUDY_RENDERED_CHECK, undefined, { timeout: 20_000, polling: 300 }),
        )
        await page.waitForTimeout(500)
      }
      // An export shows the chart, not the editing chrome: the
      // drawing toolbar leaves the capture entirely, then the chart
      // settles at its new width before the painted check re-runs.
      await page.addStyleTag({
        content: `[data-testid="drawing-toolbar"] { display: none !important; }`,
      })
      await page.waitForTimeout(300)
      await from(page.waitForFunction(PAINTED_CHECK, undefined, { timeout: 15_000, polling: 300 }))
      const grid = page.locator('[data-testid="pane-grid"]')
      return grid.screenshot({ type: "png" })
    })(),
  )
  await from(browser.close())
  if (!shot.ok) {
    throw shot.error instanceof Error ? shot.error : new Error("The screenshot render failed.")
  }
  return shot.value
}

export function readPngDimensions(buffer: Buffer): { width: number; height: number } {
  const signature = buffer.subarray(0, 8).toString("hex")
  if (signature !== "89504e470d0a1a0a" || buffer.length < 24) {
    throw new Error("The rendered screenshot is not a PNG file.")
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

export function defaultScreenshotFilename(
  layoutId: string,
  viewport: "desktop" | "phone",
  now: Date,
): string {
  const pad = (value: number): string => String(value).padStart(2, "0")
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `layout-${layoutId}-${viewport}-${stamp}.png`
}

export async function exportChartScreenshot(
  config: ScreenshotConfig,
  request: ScreenshotRequest,
): Promise<ScreenshotResult> {
  const listed = await apiJson(config, "GET", "/api/v1/layouts?limit=200", {
    token: config.apiToken,
  })
  const layouts = layoutListResponseSchema.safeParse(listed.data)
  if (!layouts.success) {
    throw new DaChartApiError(0, "DaChart API answered the layout list with an unexpected body.")
  }
  const source = layouts.data.data.find((entry) => entry.id === request.layoutId)
  if (source === undefined) {
    throw new DaChartApiError(404, `Layout ${request.layoutId} was not found.`)
  }
  const session = await openThrowawaySession(config)
  const cloneId = await cloneLayout(config, session, {
    layoutId: source.id,
    name: source.name,
    state: source.state,
  })
  const rendered = await from(
    renderLayout(config, session, request.viewport, countStudies(source.state)),
  )
  await closeThrowawaySession(config, session, cloneId)
  if (!rendered.ok) {
    throw rendered.error
  }
  const filename =
    request.filename ?? defaultScreenshotFilename(request.layoutId, request.viewport, new Date())
  const exportsDir = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "exports",
  )
  await mkdir(exportsDir, { recursive: true })
  const outputPath = path.join(exportsDir, filename)
  await writeFile(outputPath, rendered.value)
  const dimensions = readPngDimensions(rendered.value)
  return {
    path: outputPath,
    width: dimensions.width,
    height: dimensions.height,
    layoutName: source.name,
    viewport: request.viewport,
  }
}
