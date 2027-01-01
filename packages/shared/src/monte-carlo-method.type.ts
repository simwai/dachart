/**
 * How a Monte Carlo run rebuilds the trade sequence. Permutation
 * keeps the exact recorded set of trades and only changes their
 * order, so it isolates pure ordering risk. Bootstrap draws the
 * sequence with replacement, so it also resamples the set itself:
 * the worst trades can repeat and the best can vanish, which is
 * the wider, composition-inclusive reading. Research job 445 ran
 * both for exactly this distinction.
 */
export type MonteCarloMethod = 'permutation' | 'bootstrap'
