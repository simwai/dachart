// Wire contract between the DaChart API server and the web app.
// One field-case style across the API: camelCase (12-api-architecture).
// Ids are opaque strings on the wire; the database keeps integer keys and
// the server converts at the API boundary only. Request bodies are zod
// schemas: the server validates against them at the API boundary, and the
// request types derive from them (z.infer), so the validated shape and the
// typed shape cannot drift apart.

import { z } from "zod";

import { symbolRefSchema, type Candle, type CandleSource } from "./candle.js";
import { drawingSetSchema, type Drawing } from "./drawing.js";
import { layoutStateSchema, type LayoutState } from "./layout.js";

export const authRequestSchema = z.object({
  email: z.string(),
  password: z.string(),
});

export type AuthRequest = z.infer<typeof authRequestSchema>;

export interface AuthResponse {
  readonly accessToken: string;
  readonly tokenType: "Bearer";
  /** Access-token lifetime in seconds. */
  readonly expiresIn: number;
  readonly user: UserView;
}

export interface UserView {
  readonly id: string;
  readonly email: string;
}

export interface CandleSeriesResponse {
  readonly symbolId: string;
  readonly timeframe: string;
  readonly candles: readonly Candle[];
}

/** Message the web app sends on the stream socket after connecting. */
export interface StreamSubscribeMessage {
  readonly type: "subscribe";
  readonly symbolId: string;
  readonly timeframe: string;
}

/** Message the web app sends when a pane stops needing a stream. */
export interface StreamUnsubscribeMessage {
  readonly type: "unsubscribe";
  readonly symbolId: string;
  readonly timeframe: string;
}

export type StreamClientMessage = StreamSubscribeMessage | StreamUnsubscribeMessage;

/**
 * One page of a cursor-paginated list endpoint. `nextCursor` is the opaque
 * cursor for the following page (pass it back as `?cursor=`), or null when
 * this page is the last one.
 */
export interface ListResponse<T> {
  readonly data: readonly T[];
  readonly nextCursor: string | null;
}

/** A saved layout as the API returns it; `state` is the validated layout. */
export interface LayoutView {
  readonly id: string;
  readonly name: string;
  readonly state: LayoutState;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type LayoutListResponse = ListResponse<LayoutView>;

/** Body for creating a layout and for replacing one in full. */
export const saveLayoutRequestSchema = z.object({
  name: z.string(),
  state: layoutStateSchema,
});

// The public type keeps the readonly layout state (see LayoutState); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveLayoutRequest {
  readonly name: string;
  readonly state: LayoutState;
}

/** The manual drawings of one layout, as the API returns them. */
export interface DrawingsResponse {
  readonly layoutId: string;
  readonly drawings: readonly Drawing[];
}

/** Body for replacing a layout's drawings in full. */
export const saveDrawingsRequestSchema = drawingSetSchema;

// The public type keeps the readonly drawings array (see DrawingSet); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveDrawingsRequest {
  readonly drawings: readonly Drawing[];
}

/** One watchlist entry as the API returns it. */
export interface WatchlistItemView {
  readonly id: string;
  readonly symbolId: string;
  readonly source: CandleSource;
  readonly createdAt: string;
}

export type WatchlistResponse = ListResponse<WatchlistItemView>;

/** Body for adding one watchlist entry: a symbol on one source. */
export const addWatchlistItemRequestSchema = symbolRefSchema;

export type AddWatchlistItemRequest = z.infer<typeof addWatchlistItemRequestSchema>;

/** One symbol-search hit; `label` is the human-readable market/company name. */
export interface SymbolHit {
  readonly symbolId: string;
  readonly source: CandleSource;
  readonly label: string;
}

export interface SymbolSearchResponse {
  readonly results: readonly SymbolHit[];
}

/** A saved Pine script as the API returns it, source included. */
export interface ScriptView {
  readonly id: string;
  readonly name: string;
  readonly source: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type ScriptListResponse = ListResponse<ScriptView>;

/** Body for creating a script and for replacing one in full. */
export const saveScriptRequestSchema = z.object({
  name: z.string(),
  source: z.string(),
});

export type SaveScriptRequest = z.infer<typeof saveScriptRequestSchema>;

/** Message the server pushes for every live candle update. */
export interface StreamCandleMessage {
  readonly type: "candle";
  readonly candle: Candle;
}

/** Message the server pushes when a subscription cannot be served. */
export interface StreamErrorMessage {
  readonly type: "error";
  readonly detail: string;
}

export type StreamServerMessage = StreamCandleMessage | StreamErrorMessage;
