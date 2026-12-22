// Wire contract between the DaChart API server and the web app.
// One field-case style across the API: camelCase (12-api-architecture).

import type { Candle } from "./candle.js";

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
