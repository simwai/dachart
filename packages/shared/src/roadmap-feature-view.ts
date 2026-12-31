import { type RoadmapFeature } from './roadmap-feature.js'

export interface RoadmapFeatureView extends RoadmapFeature {
  readonly votes: number
}
