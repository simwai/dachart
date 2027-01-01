import { type PackRecommendation } from './pack-recommendation.interface.js'
import { type SampleScript } from './sample-script.interface.js'

export interface FreePackScript extends SampleScript {
  readonly recommendation: PackRecommendation
}
