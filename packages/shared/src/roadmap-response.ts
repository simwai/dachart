import { type RoadmapFeatureView } from "./roadmap-feature-view.js"

export interface RoadmapResponse {
  readonly features: readonly RoadmapFeatureView[]
}
