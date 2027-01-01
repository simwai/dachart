/**
 * The honest risk label every free-pack entry carries in the picker
 * and the catalogue, so a user sees what an entry does with risk
 * before running it:
 * - 'indicator': a study; it places no orders and has no risk
 *   management.
 * - 'signal-indicator': a study that marks signals; still no orders
 *   and no risk management.
 * - 'no-hard-risk': a strategy whose exits carry no hard stop loss,
 *   no take profit and no trailing stop.
 * - 'example-risk': a strategy with an example stop/target only
 *   (fixed ATR stop and fixed target, no trailing, full-equity size).
 * - 'house-risk': a strategy with the full house geometry (fill-
 *   anchored stop and target, trailing stop, risk-based sizing).
 */
export type PackRiskNote =
  'indicator' | 'signal-indicator' | 'no-hard-risk' | 'example-risk' | 'house-risk'
