import { type FeedbackCategory } from "./api-types.js"

export interface FeedbackView {
  readonly id: string
  readonly category: FeedbackCategory
  /** The sender's account email, or the address a signed-out sender typed. */
  readonly email: string | null
  readonly message: string
  readonly createdAt: string
}
