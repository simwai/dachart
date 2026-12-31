export interface WfoRng {
  /** Uniform in [0, 1). */
  nextFloat(): number
  /** Uniform integer in [0, bound). */
  nextInt(bound: number): number
  /** Standard normal sample. */
  nextGaussian(): number
}

/**
 * Mulberry32: a small seedable generator, because a sampled search
 * is only a measurement if the same seed replays the same proposal
 * sequence on any device. Math.random cannot offer that, so no
 * sampler in the search machinery may touch it.
 */
export function createSeededRng(seed: number): WfoRng {
  let state = seed >>> 0
  const nextFloat = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
  return {
    nextFloat,
    nextInt: (bound: number): number => {
      if (bound <= 1) {
        return 0
      }
      return Math.floor(nextFloat() * bound)
    },
    nextGaussian: (): number => {
      // Box–Muller on two fresh uniforms: no cached spare, so the
      // draw sequence depends only on how many samples were taken.
      const u1 = Math.max(nextFloat(), 1e-12)
      const u2 = nextFloat()
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    },
  }
}
