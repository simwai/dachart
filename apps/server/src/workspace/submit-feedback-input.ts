import { type FeedbackCategory } from "@dachart/shared/api-types.js"

export interface SubmitFeedbackInput {
  /** The authenticated sender, or undefined for a signed-out submission. */
  readonly userId: number | undefined
  /** A signed-out sender's optional address; ignored for signed-in submissions. */
  readonly email: string | undefined
  readonly category: FeedbackCategory
  readonly message: string
}
