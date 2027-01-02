import { err, from, ok, type Result } from 'super-result'

import { candleSeriesResponseSchema } from '@dachart/shared/api-types.js'
import { type CandleSeriesResponse } from '@dachart/shared/candle-series-response.interface.js'
import { shareViewSchema } from '@dachart/shared/share.js'
import { type ShareView } from '@dachart/shared/share-view.interface.js'
import { apiUrl } from './http-client'

// The share surface is the one part of the API a browser calls with
// no credential at all: the token in the path is the whole
// authorisation, so these reads send no Authorization header and
// never touch the session's refresh flow.
const SHARE_PATH_PATTERN = /^\/share\/(dcs_[A-Za-z0-9_-]+)$/

export function shareTokenFromPath(pathname: string): string | undefined {
  const match = SHARE_PATH_PATTERN.exec(pathname)
  return match?.[1]
}

async function fetchJson(path: string): Promise<Result<unknown, Error>> {
  const fetched = await from(fetch(apiUrl(path)))
  if (!fetched.ok) {
    return err(fetched.error)
  }
  if (!fetched.value.ok) {
    return err(new Error(`request failed with ${fetched.value.status}`))
  }
  const body = await from(fetched.value.json())
  if (!body.ok) {
    return err(new Error('response was not valid JSON'))
  }
  return ok(body.value)
}

export async function fetchShareView(token: string): Promise<Result<ShareView, Error>> {
  const body = await fetchJson(`/shares/${encodeURIComponent(token)}`)
  if (!body.ok) {
    return body
  }
  const parsed = shareViewSchema.safeParse(body.value)
  if (!parsed.success) {
    return err(new Error('response did not match the expected shape'))
  }
  return ok(parsed.data)
}

export async function fetchShareCandles(
  token: string,
  pane: { readonly symbolId: string; readonly source: string; readonly timeframe: string },
): Promise<Result<CandleSeriesResponse, Error>> {
  const params = new URLSearchParams({
    symbolId: pane.symbolId,
    timeframe: pane.timeframe,
    source: pane.source,
    limit: '500',
  })
  const body = await fetchJson(`/shares/${encodeURIComponent(token)}/candles?${params.toString()}`)
  if (!body.ok) {
    return body
  }
  const parsed = candleSeriesResponseSchema.safeParse(body.value)
  if (!parsed.success) {
    return err(new Error('response did not match the expected shape'))
  }
  return ok(parsed.data)
}
