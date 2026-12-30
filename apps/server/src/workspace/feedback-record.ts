import { type FeedbackCategory } from "@dachart/shared/api-types.js"

export interface FeedbackRecord {
  readonly id: number
  readonly category: FeedbackCategory
  /** The sender's account email, or the address a signed-out sender typed; null when neither exists. */
  readonly email: string | null
  readonly message: string
  readonly createdAt: string
}
