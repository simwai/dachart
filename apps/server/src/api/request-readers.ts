import type { Context } from 'hono'
import { err, ok, type Result } from 'super-result'

import {
  authRequestSchema,
  fundingHistoryQuerySchema,
  saveDrawingsRequestSchema,
  saveLayoutRequestSchema,
  saveScriptRequestSchema,
  type AuthRequest,
  type SaveScriptRequest,
} from '@dachart/shared/api-types.js'
import { type SaveDrawingsRequest } from '@dachart/shared/save-drawings-request.interface.js'
import { type SaveLayoutRequest } from '@dachart/shared/save-layout-request.interface.js'
import {
  saveNamedParamSetRequestSchema,
  type SaveNamedParamSetRequest,
} from '@dachart/shared/save-named-param-set-request.js'
import {
  renameParamSetRequestSchema,
  type RenameParamSetRequest,
} from '@dachart/shared/rename-param-set-request.js'
import {
  saveParamRunRequestSchema,
  type SaveParamRunRequest,
} from '@dachart/shared/save-param-run-request.js'
import {
  updateAccountSettingsRequestSchema,
  type UpdateAccountSettingsRequest,
} from '@dachart/shared/update-account-settings-request.js'
import { SYMBOL_ID_PATTERN, type CandleSource } from '@dachart/shared/candle-schemas.js'
import { parseCandleSource } from '@dachart/shared/candle-helpers.js'
import { MAX_PANES } from '@dachart/shared/layout.js'
import { HttpProblem } from '../http/http-problem.js'
import { type PageRequest } from '../workspace/page-request.interface.js'
import { MAX_SCRIPT_SOURCE_LENGTH } from '../workspace/script-service.js'

export const MAX_BODY_BYTES = 16_384
export const MAX_SCRIPT_BODY_BYTES = MAX_SCRIPT_SOURCE_LENGTH + 65_536
// A layout state carries one applied study per pane, and a study's
// source can be as large as a library script's; the limit fits every
// pane at that size plus the rest of the state, with the same
// per-route headroom pattern as the script route.
export const MAX_LAYOUT_BODY_BYTES = MAX_PANES * MAX_SCRIPT_BODY_BYTES + 65_536
export const MAX_DRAWINGS_BODY_BYTES = 512 * 1024
// A parameter set carries one script's full input record plus its
// origin label; the cap sits far above that payload and far below
// anything that could starve the event loop while buffering.
export const MAX_PARAM_SET_BODY_BYTES = 256 * 1024
// A full package carries up to 5,000 trades and 20,000 equity points;
// the cap sits well above that payload and well below anything that
// could starve the event loop while buffering.
export const MAX_RESULT_BODY_BYTES = 8 * 1024 * 1024
export const MAX_SERIES_BODY_BYTES = 8 * 1024 * 1024
// A snapshot carries every study output of up to four panes; the cap
// matches the series budget twice over, for panes that each carry a
// full set of plots.
export const MAX_SNAPSHOT_BODY_BYTES = 16 * 1024 * 1024

const DEFAULT_PAGE_LIMIT = 50
const MAX_PAGE_LIMIT = 200

/**
 * A malformed cursor is a 400: silently restarting the list would hide a
 * client bug. An unusable limit instead falls back to the default, matching
 * the candles endpoint's lenient handling.
 */
export function readPageRequest(c: Context): Result<PageRequest, HttpProblem> {
  const limitRaw = Number(c.req.query('limit'))
  const limit =
    Number.isInteger(limitRaw) && limitRaw >= 1
      ? Math.min(limitRaw, MAX_PAGE_LIMIT)
      : DEFAULT_PAGE_LIMIT
  const cursorRaw = c.req.query('cursor')
  if (cursorRaw === undefined || cursorRaw === '') {
    return ok({ cursor: undefined, limit })
  }
  const decoded = Buffer.from(cursorRaw, 'base64url').toString('utf8')
  const cursor = Number(decoded)
  if (!/^[0-9]+$/.test(decoded) || !Number.isInteger(cursor) || cursor < 1) {
    return err(
      new HttpProblem(
        400,
        'Invalid Cursor',
        'The cursor query parameter is not a valid page cursor.',
      ),
    )
  }
  return ok({ cursor, limit })
}

export async function readJsonBody(
  c: Context,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<Result<unknown, HttpProblem>> {
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = c.req.raw.body?.getReader()
  if (reader !== undefined) {
    for (;;) {
      // The fetch stream types lose the chunk type on the way through
      // Hono's raw request, so the read result is pinned to the byte
      // shape the body actually carries.
      const { done, value } = (await reader.read()) as { done: boolean; value: Uint8Array }
      if (done) {
        break
      }
      size += value.byteLength
      if (size > maxBytes) {
        void reader.cancel()
        return err(
          new HttpProblem(413, 'Body Too Large', 'The request body exceeds the size limit.'),
        )
      }
      chunks.push(value)
    }
  }
  const text = Buffer.concat(chunks).toString('utf8')
  try {
    return ok(JSON.parse(text) as unknown)
  } catch {
    return err(new HttpProblem(400, 'Invalid JSON', 'The request body is not valid JSON.'))
  }
}

export function readAuthRequest(body: unknown): Result<AuthRequest, HttpProblem> {
  if (typeof body !== 'object' || body === null) {
    return err(
      new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with email and password.'),
    )
  }
  const parsed = authRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(new HttpProblem(400, 'Invalid Body', 'Fields email and password must be strings.'))
  }
  return ok(parsed.data)
}

export function readSymbolId(c: Context): Result<string, HttpProblem> {
  const symbolId = c.req.query('symbolId') ?? ''
  if (!SYMBOL_ID_PATTERN.test(symbolId)) {
    return err(
      new HttpProblem(400, 'Invalid Symbol', 'Query parameter symbolId is missing or invalid.'),
    )
  }
  return ok(symbolId)
}

// The native Bybit feed predates per-exchange sources, so an absent
// source parameter keeps meaning Bybit; a present one must name a
// crypto source, because the stock feed has its own endpoint.
export function readCryptoSource(c: Context): Result<CandleSource, HttpProblem> {
  const raw = c.req.query('source')
  if (raw === undefined) {
    return ok('bybit')
  }
  const source = parseCandleSource(raw)
  if (source === undefined || source === 'yahoo') {
    return err(
      new HttpProblem(400, 'Invalid Source', 'Query parameter source is not a crypto source.'),
    )
  }
  return ok(source)
}

// The tester asks for the span of its own trades, and the oldest
// Bybit perpetuals have been settling funding since 2020 — a span
// cap below the full listed history makes the tester report real
// Bybit funding as unavailable on exactly the long backtests it
// exists for (Simon's report, 2027-01-02). Twelve years covers
// every listed history with headroom; the fetch walk underneath
// stays page-budgeted, so the cap is a sanity bound, not the cost
// control.
const MAX_FUNDING_RANGE_MS = 12 * 365.25 * 86_400_000

export function readFundingRange(
  c: Context,
): Result<{ sinceMs: number; untilMs: number }, HttpProblem> {
  const parsed = fundingHistoryQuerySchema.safeParse({
    sinceMs: c.req.query('sinceMs'),
    untilMs: c.req.query('untilMs'),
  })
  if (!parsed.success) {
    return err(
      new HttpProblem(
        400,
        'Invalid Range',
        'Query parameters sinceMs and untilMs must be epoch milliseconds.',
      ),
    )
  }
  const { sinceMs, untilMs } = parsed.data
  if (untilMs <= sinceMs || untilMs - sinceMs > MAX_FUNDING_RANGE_MS) {
    return err(
      new HttpProblem(
        400,
        'Invalid Range',
        'untilMs must be after sinceMs, over a span of at most twelve years.',
      ),
    )
  }
  return ok({ sinceMs, untilMs })
}

export function readSaveLayoutRequest(body: unknown): Result<SaveLayoutRequest, HttpProblem> {
  if (typeof body !== 'object' || body === null) {
    return err(new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with name and state.'))
  }
  const parsed = saveLayoutRequestSchema.safeParse(body)
  if (!parsed.success) {
    // Only the first issue decides: a state failure keeps its own problem,
    // anything else is reported against the name.
    const issue = parsed.error.issues[0]
    if (issue?.path[0] === 'state') {
      return err(
        new HttpProblem(
          400,
          'Invalid Layout State',
          'The layout state does not match the layout contract.',
        ),
      )
    }
    return err(new HttpProblem(400, 'Invalid Body', 'Field name must be a string.'))
  }
  return ok(parsed.data)
}

export function readSaveDrawingsRequest(body: unknown): Result<SaveDrawingsRequest, HttpProblem> {
  const parsed = saveDrawingsRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(
      new HttpProblem(400, 'Invalid Drawings', 'The drawings do not match the drawing contract.'),
    )
  }
  return ok(parsed.data)
}

export function readUpdateAccountSettingsRequest(
  body: unknown,
): Result<UpdateAccountSettingsRequest, HttpProblem> {
  const parsed = updateAccountSettingsRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(
      new HttpProblem(
        400,
        'Invalid Account Settings',
        'The settings do not match the account-settings contract.',
      ),
    )
  }
  return ok(parsed.data)
}

export function readSaveParamRunRequest(body: unknown): Result<SaveParamRunRequest, HttpProblem> {
  const parsed = saveParamRunRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(
      new HttpProblem(
        400,
        'Invalid Parameter Run',
        'The run does not match the parameter-run contract.',
      ),
    )
  }
  return ok(parsed.data)
}

export function readSaveNamedParamSetRequest(
  body: unknown,
): Result<SaveNamedParamSetRequest, HttpProblem> {
  const parsed = saveNamedParamSetRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(
      new HttpProblem(
        400,
        'Invalid Parameter Set',
        'The set does not match the parameter-set contract.',
      ),
    )
  }
  return ok(parsed.data)
}

export function readRenameParamSetRequest(
  body: unknown,
): Result<RenameParamSetRequest, HttpProblem> {
  const parsed = renameParamSetRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(
      new HttpProblem(
        400,
        'Invalid Set Name',
        'Field name must be a string of 1 to 60 characters.',
      ),
    )
  }
  return ok(parsed.data)
}

export function readSaveScriptRequest(body: unknown): Result<SaveScriptRequest, HttpProblem> {
  if (typeof body !== 'object' || body === null) {
    return err(new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with name and source.'))
  }
  const parsed = saveScriptRequestSchema.safeParse(body)
  if (!parsed.success) {
    return err(new HttpProblem(400, 'Invalid Body', 'Fields name and source must be strings.'))
  }
  return ok(parsed.data)
}

export function readPathId(segment: string | undefined): number | undefined {
  const id = Number(segment)
  return Number.isInteger(id) && id >= 1 ? id : undefined
}
