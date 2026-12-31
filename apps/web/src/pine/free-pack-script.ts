import { type PackRecommendation } from './pack-recommendation.js'
import { type SampleScript } from './sample-script.js'

export interface FreePackScript extends SampleScript {
  readonly recommendation: PackRecommendation
}
