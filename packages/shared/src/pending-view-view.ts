import { type OpenChartRequest } from "./results.js"

export interface PendingViewView extends OpenChartRequest {
  readonly id: string
  readonly createdAt: string
}
