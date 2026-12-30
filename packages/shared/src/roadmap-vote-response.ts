export interface RoadmapVoteResponse {
  readonly featureId: string
  readonly votes: number
  /** False when this browser had already voted: the count did not move. */
  readonly counted: boolean
}
