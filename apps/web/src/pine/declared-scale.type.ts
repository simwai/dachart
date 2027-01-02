/**
 * Scale assignment for one pane surface: which price scale each of a
 * study's plots attaches to, whether its last value earns a chip on
 * that scale, and whether it may stretch the scale's autoscale range.
 *
 * The engine reports no scale information, so the assignment is
 * derived from what the chart can see: the script's declared scale
 * (parsed from its declaration, the only place Pine states it) and
 * the magnitudes the plots actually take next to the pane's own price
 * range. A plot whose recent values live near the price range shares
 * the price scale; a plot living somewhere else entirely (a stale
 * strategy level far from the market, a count, a percentage) must not
 * stretch the price scale or park its value on the price axis --
 * TradingView keeps such plots on their own scale for the same
 * reason. The plot still draws at its true price position; only its
 * claim on the axis is removed.
 */
export type DeclaredScale = 'left' | 'right' | 'none'
