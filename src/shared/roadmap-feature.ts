import { type RoadmapFeatureStatus } from "./roadmap.js"

export interface RoadmapFeature {
  readonly id: string
  readonly status: RoadmapFeatureStatus
  readonly titleEn: string
  readonly titleDe: string
  readonly descriptionEn: string
  readonly descriptionDe: string
}
