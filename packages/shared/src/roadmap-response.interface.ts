import { type RoadmapFeatureView } from './roadmap-feature-view.interface.js'

export interface RoadmapResponse {
  readonly features: readonly RoadmapFeatureView[]
}
