import { type RoadmapFeature } from './roadmap-feature.interface.js'

export interface RoadmapFeatureView extends RoadmapFeature {
  readonly votes: number
}
