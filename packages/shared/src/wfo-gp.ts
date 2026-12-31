export interface WfoGpModel {
  /** Posterior mean at a point, in the observations' own units. */
  mean(point: readonly number[]): number
  /** Posterior standard deviation at a point, same units. */
  sd(point: readonly number[]): number
}

function matern52(left: readonly number[], right: readonly number[], lengthScale: number): number {
  let squared = 0
  for (let i = 0; i < left.length; i += 1) {
    const diff = ((left[i] ?? 0) - (right[i] ?? 0)) / lengthScale
    squared += diff * diff
  }
  const distance = Math.sqrt(squared)
  const scaled = Math.sqrt(5) * distance
  return (1 + scaled + (5 / 3) * distance * distance) * Math.exp(-scaled)
}

/** Cholesky factor of a symmetric positive-definite matrix, with
 * escalating diagonal jitter: a kernel matrix over near-duplicate
 * points can be numerically singular, and a failed factorisation
 * must degrade the surrogate, never fail the search. Returns
 * undefined when even the largest jitter cannot factor it. */
function cholesky(matrix: readonly (readonly number[])[]): number[][] | undefined {
  const n = matrix.length
  for (const jitter of [1e-10, 1e-8, 1e-6, 1e-4]) {
    const factor: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0))
    let ok = true
    for (let i = 0; i < n && ok; i += 1) {
      const row = factor[i] as number[]
      for (let j = 0; j <= i; j += 1) {
        let sum = (matrix[i]?.[j] ?? 0) + (i === j ? jitter : 0)
        for (let k = 0; k < j; k += 1) {
          sum -= (row[k] ?? 0) * (factor[j]?.[k] ?? 0)
        }
        if (i === j) {
          if (sum <= 0) {
            ok = false
            break
          }
          row[j] = Math.sqrt(sum)
        } else {
          row[j] = sum / ((factor[j] as number[])[j] as number)
        }
      }
    }
    if (ok) {
      return factor
    }
  }
  return undefined
}

function solveWithFactor(factor: readonly (readonly number[])[], rhs: readonly number[]): number[] {
  const n = factor.length
  const forward: number[] = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i += 1) {
    let sum = rhs[i] ?? 0
    for (let k = 0; k < i; k += 1) {
      sum -= (factor[i]?.[k] ?? 0) * (forward[k] ?? 0)
    }
    forward[i] = sum / ((factor[i] as number[])[i] as number)
  }
  const solution: number[] = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = forward[i] ?? 0
    for (let k = i + 1; k < n; k += 1) {
      sum -= (factor[k]?.[i] ?? 0) * (solution[k] ?? 0)
    }
    solution[i] = sum / ((factor[i] as number[])[i] as number)
  }
  return solution
}

/**
 * A Gaussian-process surrogate with a Matérn-5/2 kernel over the
 * encoded space. Scores are standardised before fitting so one
 * length scale serves STERN and Calmar alike; predictions map back
 * to score units. When the factorisation fails outright the model
 * falls back to a constant mean with the observed spread as its
 * deviation — Expected Improvement then explores uniformly, which
 * is the honest degradation, not a fabricated surface.
 */
export function fitGaussianProcess(
  points: readonly (readonly number[])[],
  values: readonly number[],
  lengthScale: number,
): WfoGpModel {
  const count = values.length
  const mean = count > 0 ? values.reduce((total, value) => total + value, 0) / count : 0
  const variance =
    count > 0
      ? values.reduce((total, value) => total + (value - mean) * (value - mean), 0) / count
      : 0
  const sd = Math.sqrt(variance) > 1e-12 ? Math.sqrt(variance) : 1
  const standardised = values.map((value) => (value - mean) / sd)
  const kernel: number[][] = points.map((left) =>
    points.map((right) => matern52(left, right, lengthScale)),
  )
  const factor = cholesky(kernel)
  if (factor === undefined) {
    return { mean: () => mean, sd: () => sd }
  }
  const alpha = solveWithFactor(factor, standardised)
  return {
    mean: (point) => {
      let prediction = 0
      for (const [index, observed] of points.entries()) {
        prediction += (alpha[index] ?? 0) * matern52(observed, point, lengthScale)
      }
      return mean + prediction * sd
    },
    sd: (point) => {
      const cross = points.map((observed) => matern52(observed, point, lengthScale))
      const solved = solveWithFactor(factor, cross)
      let reduction = 0
      for (const [index, value] of cross.entries()) {
        reduction += value * (solved[index] ?? 0)
      }
      return sd * Math.sqrt(Math.max(0, 1 - reduction))
    },
  }
}

function normalCdf(value: number): number {
  // Abramowitz–Stegun 7.1.26: |error| below 7.5e-8, far under the
  // precision a proposal ranking can use.
  const sign = value < 0 ? -1 : 1
  const x = Math.abs(value) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const erf =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x)
  return 0.5 * (1 + sign * erf)
}

function normalPdf(value: number): number {
  return Math.exp(-0.5 * value * value) / Math.sqrt(2 * Math.PI)
}

/** Expected improvement over the best observed score, for a
 * maximisation problem. A point the surrogate is sure about earns
 * only its predicted gain; uncertainty is what pays. */
export function expectedImprovement(mean: number, sd: number, best: number): number {
  if (sd <= 1e-12) {
    return Math.max(0, mean - best)
  }
  const improvement = mean - best - 0.01
  const z = improvement / sd
  return improvement * normalCdf(z) + sd * normalPdf(z)
}
