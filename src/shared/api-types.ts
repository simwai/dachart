// Wire contract between the DaChart API server and the web app.
// One field-case style across the API: camelCase (12-api-architecture).

import type { Candle, CandleSource } from "./candle.js";
import type { Drawing } from "./drawing.js";
import type { LayoutState } from "./layout.js";

export interface AuthRequest {
  readonly email: string;
  readonly password: string;
}

export interface AuthResponse {
  readonly accessToken: string;
  readonly tokenType: "Bearer";
  /** Access-token lifetime in seconds. */
  readonly expiresIn: number;
  readonly user: UserView;
}

export interface UserView {
  readonly id: number;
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

/** A saved layout as the API returns it; `state` is the validated layout. */
export interface LayoutView {
  readonly id: number;
  readonly name: string;
  readonly state: LayoutState;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LayoutListResponse {
  readonly layouts: readonly LayoutView[];
}

/** Body for creating a layout and for replacing one in full. */
export interface SaveLayoutRequest {
  readonly name: string;
  readonly state: LayoutState;
}

/** The manual drawings of one layout, as the API returns them. */
export interface DrawingsResponse {
  readonly layoutId: number;
  readonly drawings: readonly Drawing[];
}

/** Body for replacing a layout's drawings in full. */
export interface SaveDrawingsRequest {
  readonly drawings: readonly Drawing[];
}

/** One watchlist entry as the API returns it. */
export interface WatchlistItemView {
  readonly id: number;
  readonly symbolId: string;
  readonly source: CandleSource;
  readonly createdAt: string;
}

export interface WatchlistResponse {
  readonly items: readonly WatchlistItemView[];
}

export interface AddWatchlistItemRequest {
  readonly symbolId: string;
  readonly source: CandleSource;
}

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
  readonly id: number;
  readonly name: string;
  readonly source: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ScriptListResponse {
  readonly scripts: readonly ScriptView[];
}

/** Body for creating a script and for replacing one in full. */
export interface SaveScriptRequest {
  readonly name: string;
  readonly source: string;
}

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
