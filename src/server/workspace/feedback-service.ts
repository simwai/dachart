import { err, ok, type Result } from "super-result"
import { LessThan, type FindOptionsWhere, type Repository } from "typeorm"

import type { FeedbackCategory } from "../../shared/api-types.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { FeedbackEntity } from "../db/feedback-entity.js"
import { UserEntity } from "../db/user-entity.js"
import { HttpProblem } from "../errors.js"
import { cutPage, type Page, type PageRequest } from "./pagination.js"

export const MAX_FEEDBACK_MESSAGE_LENGTH = 4000

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface FeedbackRecord {
  readonly id: number
  readonly category: FeedbackCategory
  /** The sender's account email, or the address a signed-out sender typed; null when neither exists. */
  readonly email: string | null
  readonly message: string
  readonly createdAt: string
}

export interface SubmitFeedbackInput {
  /** The authenticated sender, or undefined for a signed-out submission. */
  readonly userId: number | undefined
  /** A signed-out sender's optional address; ignored for signed-in submissions. */
  readonly email: string | undefined
  readonly category: FeedbackCategory
  readonly message: string
}

function toCategory(raw: string): FeedbackCategory {
  return raw === "bug" || raw === "idea" ? raw : "other"
}

export class FeedbackService {
  private readonly _db: Database

  constructor(db: Database) {
    this._db = db
  }

  async submit(input: SubmitFeedbackInput): Promise<Result<FeedbackRecord, HttpProblem>> {
    const message = input.message.trim()
    if (message.length < 1 || message.length > MAX_FEEDBACK_MESSAGE_LENGTH) {
      return err(
        new HttpProblem(
          400,
          "Invalid Feedback",
          `The message must be between 1 and ${MAX_FEEDBACK_MESSAGE_LENGTH} characters.`,
        ),
      )
    }
    let email: string | null = null
    if (input.userId !== undefined) {
      const user = await this._db
        .getRepository(UserEntity)
        .findOne({ where: { id: input.userId }, select: { id: true, email: true } })
      if (!user) {
        return err(new HttpProblem(401, "Unknown User", "The token's account no longer exists."))
      }
      email = user.email
    } else if (input.email !== undefined && input.email !== "") {
      if (!EMAIL_PATTERN.test(input.email)) {
        return err(new HttpProblem(400, "Invalid Email", "The email address is not well-formed."))
      }
      email = input.email
    }
    const row = await this._items().save({
      userId: input.userId ?? null,
      email,
      category: input.category,
      message,
      createdAt: epochSecondsNow(),
    })
    if (!row) {
      return err(new HttpProblem(500, "Feedback Not Saved", "The feedback could not be stored."))
    }
    return ok({
      id: row.id,
      category: input.category,
      email,
      message,
      createdAt: row.createdAt,
    })
  }

  /** The operator inbox: newest first, so a fresh report is never buried under old ones. */
  async list(page: PageRequest): Promise<Page<FeedbackRecord>> {
    const where: FindOptionsWhere<FeedbackEntity> = {}
    if (page.cursor !== undefined) {
      where.id = LessThan(page.cursor)
    }
    const rows = await this._items().find({
      where,
      order: { id: "DESC" },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return {
      items: cut.items.map((row) => ({
        id: row.id,
        category: toCategory(row.category),
        email: row.email,
        message: row.message,
        createdAt: row.createdAt,
      })),
      nextCursor: cut.nextCursor,
    }
  }

  private _items(): Repository<FeedbackEntity> {
    return this._db.getRepository(FeedbackEntity)
  }
}
