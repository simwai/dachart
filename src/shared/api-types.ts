import { z } from "zod"

import { symbolRefSchema, type Candle, type CandleSource } from "./candle.js"
import { drawingSetSchema, type Drawing } from "./drawing.js"
import { layoutStateSchema, type LayoutState } from "./layout.js"

export const authRequestSchema = z.object({
  email: z.string(),
  password: z.string(),
})

export type AuthRequest = z.infer<typeof authRequestSchema>

export interface AuthResponse {
  readonly accessToken: string
  readonly tokenType: "Bearer"
  readonly expiresIn: number
  readonly user: UserView
}

export interface UserView {
  readonly id: string
  readonly email: string
}

export interface CandleSeriesResponse {
  readonly symbolId: string
  readonly timeframe: string
  readonly candles: readonly Candle[]
}

export interface StreamSubscribeMessage {
  readonly type: "subscribe"
  readonly symbolId: string
  readonly timeframe: string
}

export interface StreamUnsubscribeMessage {
  readonly type: "unsubscribe"
  readonly symbolId: string
  readonly timeframe: string
}

export type StreamClientMessage = StreamSubscribeMessage | StreamUnsubscribeMessage

/**
 * One page of a cursor-paginated list endpoint. `nextCursor` is the opaque
 * cursor for the following page (pass it back as `?cursor=`), or null when
 * this page is the last one.
 */
export interface ListResponse<T> {
  readonly data: readonly T[]
  readonly nextCursor: string | null
}

export interface LayoutView {
  readonly id: string
  readonly name: string
  readonly state: LayoutState
  readonly createdAt: string
  readonly updatedAt: string
}

export type LayoutListResponse = ListResponse<LayoutView>

export const saveLayoutRequestSchema = z.object({
  name: z.string(),
  state: layoutStateSchema,
})

// The public type keeps the readonly layout state (see LayoutState); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveLayoutRequest {
  readonly name: string
  readonly state: LayoutState
}

export interface DrawingsResponse {
  readonly layoutId: string
  readonly drawings: readonly Drawing[]
}

export const saveDrawingsRequestSchema = drawingSetSchema

// The public type keeps the readonly drawings array (see DrawingSet); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveDrawingsRequest {
  readonly drawings: readonly Drawing[]
}

export interface WatchlistItemView {
  readonly id: string
  readonly symbolId: string
  readonly source: CandleSource
  readonly createdAt: string
}

export type WatchlistResponse = ListResponse<WatchlistItemView>

export const addWatchlistItemRequestSchema = symbolRefSchema

export type AddWatchlistItemRequest = z.infer<typeof addWatchlistItemRequestSchema>

/** One symbol-search hit; `label` is the human-readable market/company name. */
export interface SymbolHit {
  readonly symbolId: string
  readonly source: CandleSource
  readonly label: string
}

export interface SymbolSearchResponse {
  readonly results: readonly SymbolHit[]
}

export interface ScriptView {
  readonly id: string
  readonly name: string
  readonly source: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type ScriptListResponse = ListResponse<ScriptView>

export const saveScriptRequestSchema = z.object({
  name: z.string(),
  source: z.string(),
})

export type SaveScriptRequest = z.infer<typeof saveScriptRequestSchema>

export interface StreamCandleMessage {
  readonly type: "candle"
  readonly candle: Candle
}

export interface StreamErrorMessage {
  readonly type: "error"
  readonly detail: string
}

export type StreamServerMessage = StreamCandleMessage | StreamErrorMessage
