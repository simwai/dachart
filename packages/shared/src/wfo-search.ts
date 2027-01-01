import { type WfoCandidate } from './wfo-candidate.interface.js'

import { expectedImprovement, fitGaussianProcess } from './wfo-gp.js'

import { createSeededRng } from './create-seeded-rng.js'
import { type WfoRng } from './wfo-rng.interface.js'

import { type WfoSearchOptions } from './wfo-search-options.interface.js'

import { type WfoSearcher } from './wfo-searcher.interface.js'

import {
  defaultsCandidate,
  encodeSearchCandidate,
  enumerateSearchCandidates,
  randomSearchCandidate,
  searchCandidateKey,
  searchSpaceSize,
} from './wfo-search-space-helpers.js'
import { type WfoSearchSpace } from './wfo-search-space.interface.js'

/** Random points evaluated before the surrogate takes over: a GP
 * fitted on fewer points than this is mostly prior, so the first
 * proposals map the space instead of pretending to model it. */
const INITIAL_DESIGN_SIZE = 5

/** Candidate pool the surrogate scores per proposal. Large enough
 * that the EI winner is a real choice, small enough that scoring
 * it stays cheaper than one backtest by orders of magnitude. */
const SURROGATE_POOL_SIZE = 1024

/** Kernel length scale in encoded units, where each numeric axis
 * spans [0, 1] and a categorical switch is √2 away. */
const GP_LENGTH_SCALE = 0.45

/** Spaces up to this size are enumerated exactly when the
 * exhaustive-fallback question is asked; beyond it the question is
 * moot, because no budget the audit admits could cover them. */
const EXACT_COUNT_CAP = 25_000

class GridSearcher implements WfoSearcher {
  readonly exhaustive = true
  private cursor = 0
  private evaluated = 0

  constructor(private readonly candidates: readonly WfoCandidate[]) {}

  get evaluatedCount(): number {
    return this.evaluated
  }

  get plannedTrials(): number {
    return this.candidates.length
  }

  next(): WfoCandidate | undefined {
    const candidate = this.candidates[this.cursor]
    if (candidate === undefined) {
      return undefined
    }
    this.cursor += 1
    return candidate
  }

  observe(): void {
    this.evaluated += 1
  }
}

class RandomSearcher implements WfoSearcher {
  readonly exhaustive = false
  private readonly taken = new Set<string>()
  private evaluated = 0

  constructor(
    private readonly space: WfoSearchSpace,
    private readonly budget: number,
    private readonly rng: WfoRng,
  ) {}

  get evaluatedCount(): number {
    return this.evaluated
  }

  get plannedTrials(): number {
    return this.budget
  }

  next(): WfoCandidate | undefined {
    if (this.evaluated >= this.budget) {
      return undefined
    }
    const candidate = randomSearchCandidate(this.space, this.rng, this.taken)
    if (candidate === undefined) {
      return undefined
    }
    this.taken.add(searchCandidateKey(candidate))
    return candidate
  }

  observe(): void {
    this.evaluated += 1
  }
}

interface Observation {
  readonly candidate: WfoCandidate
  readonly point: readonly number[]
  readonly score: number | undefined
}

class BayesianSearcher implements WfoSearcher {
  readonly exhaustive = false
  private readonly taken = new Set<string>()
  private readonly observations: Observation[] = []
  private evaluated = 0

  constructor(
    private readonly space: WfoSearchSpace,
    private readonly budget: number,
    private readonly rng: WfoRng,
  ) {}

  get evaluatedCount(): number {
    return this.evaluated
  }

  get plannedTrials(): number {
    return this.budget
  }

  next(): WfoCandidate | undefined {
    if (this.evaluated >= this.budget) {
      return undefined
    }
    if (this.observations.length === 0) {
      const defaults = defaultsCandidate(this.space)
      if (defaults !== undefined && !this.taken.has(searchCandidateKey(defaults))) {
        this.taken.add(searchCandidateKey(defaults))
        return defaults
      }
    }
    if (this.observations.length < Math.min(INITIAL_DESIGN_SIZE, this.budget)) {
      return this.untriedRandom()
    }
    return this.surrogateProposal() ?? this.untriedRandom()
  }

  observe(candidate: WfoCandidate, score: number | undefined): void {
    this.evaluated += 1
    this.taken.add(searchCandidateKey(candidate))
    this.observations.push({
      candidate,
      point: encodeSearchCandidate(this.space, candidate),
      score,
    })
  }

  private untriedRandom(): WfoCandidate | undefined {
    const candidate = randomSearchCandidate(this.space, this.rng, this.taken)
    if (candidate === undefined) {
      return undefined
    }
    this.taken.add(searchCandidateKey(candidate))
    return candidate
  }

  private surrogateProposal(): WfoCandidate | undefined {
    const finite = this.observations
      .map((observation) => observation.score)
      .filter((score): score is number => score !== undefined)
    // Candidates that produced no score (an undefined Calmar, an
    // errored run) still carry information — the search must not
    // return to them — so they enter the fit below every real
    // score instead of vanishing from the surrogate's world.
    const range = finite.length === 0 ? 0 : Math.max(...finite) - Math.min(...finite)
    const fill = finite.length === 0 ? 0 : Math.min(...finite) - Math.max(0.1 * range, 1)
    const values = this.observations.map((observation) => observation.score ?? fill)
    const best = finite.length === 0 ? fill : Math.max(...finite)
    const model = fitGaussianProcess(
      this.observations.map((observation) => observation.point),
      values,
      GP_LENGTH_SCALE,
    )
    let winner: WfoCandidate | undefined
    let winnerImprovement = Number.NEGATIVE_INFINITY
    const poolKeys = new Set<string>()
    for (let drawn = 0; drawn < SURROGATE_POOL_SIZE; drawn += 1) {
      const candidate = randomSearchCandidate(this.space, this.rng, poolKeys)
      if (candidate === undefined) {
        break
      }
      const key = searchCandidateKey(candidate)
      poolKeys.add(key)
      if (this.taken.has(key)) {
        continue
      }
      const point = encodeSearchCandidate(this.space, candidate)
      const improvement = expectedImprovement(model.mean(point), model.sd(point), best)
      if (improvement > winnerImprovement) {
        winnerImprovement = improvement
        winner = candidate
      }
    }
    if (winner !== undefined) {
      this.taken.add(searchCandidateKey(winner))
    }
    return winner
  }
}

/**
 * Build the search for one fold (or the single window). A space
 * whose effective size fits inside the budget is enumerated whole
 * whatever sampler was requested — sampling a space you can afford
 * to measure completely would trade information for ceremony, and
 * the run is labelled exhaustive so the label stays honest.
 */
export function createWfoSearcher(options: WfoSearchOptions): WfoSearcher {
  const { kind, space, budget, seed } = options
  if (kind === 'grid' || searchSpaceSize(space, EXACT_COUNT_CAP) <= EXACT_COUNT_CAP) {
    const all = enumerateSearchCandidates(space)
    if (kind === 'grid' || all.length <= budget) {
      return new GridSearcher(all)
    }
  }
  const rng = createSeededRng(seed)
  return kind === 'random'
    ? new RandomSearcher(space, budget, rng)
    : new BayesianSearcher(space, budget, rng)
}
