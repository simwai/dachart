/**
 * How far one trade travelled while it was open, read from the
 * candles between its entry and exit bars: the most it ever ran in
 * the trade's favour (MFE) and the most it ever ran against it
 * (MAE), in money and as a percent of the money tied up at entry.
 * MAE is signed (zero or negative) and MFE zero or positive — the
 * same sign convention as gross loss and gross profit, so the pair
 * always reads as "ran up to this far for me, up to this far
 * against me".
 */
export interface TradeExcursion {
  readonly mfe: number
  readonly mae: number
  readonly mfePct: number | undefined
  readonly maePct: number | undefined
}
