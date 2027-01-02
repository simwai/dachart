// The community layer over user scripts: publications, boosts,
// comments, reports and symbol follows. Publications are public and
// open-source in v1 — there is no protected or invite-only reading
// until one is deliberately built. Counts (boosts, comments, author
// totals) are always derived from their rows at read time, never
// stored, so a number a reader sees cannot drift from the rows that
// make it up.
import { inject, injectable } from 'tsyringe'
import { err, ok, type Result } from 'super-result'
import { In, LessThan, type FindOptionsWhere, type Repository } from 'typeorm'

import { PUBLICATION_EDIT_WINDOW_MINUTES } from '@dachart/shared/community.js'
import { scriptKindOf } from '@dachart/shared/script-kind.js'

import { ADMIN_EMAILS, DATABASE } from '../composition-tokens.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { CommunityReportEntity } from '../db/community-report-entity.js'
import { PublicationCommentEntity } from '../db/publication-comment-entity.js'
import { PublicationEntity } from '../db/publication-entity.js'
import { PublicationVersionEntity } from '../db/publication-version-entity.js'
import { ScriptBoostEntity } from '../db/script-boost-entity.js'
import { ScriptEntity } from '../db/script-entity.js'
import { SymbolFollowEntity } from '../db/symbol-follow-entity.js'
import { UserEntity } from '../db/user-entity.js'
import { HttpProblem } from '../http/http-problem.js'
import { type AuthorProfileRecord } from './author-profile-record.interface.js'
import { type AuthorPage } from './author-page.interface.js'
import { type BoostOutcome } from './boost-outcome.interface.js'
import { type CommunitySearchResult } from './community-search-result.interface.js'
import { type FeedRequest } from './feed-request.interface.js'
import { type CommunityReportRecord } from './community-report-record.interface.js'
import { cutPage } from './pagination.js'
import { type Page } from './page.interface.js'
import { type PageRequest } from './page-request.interface.js'
import { type PublicationCommentRecord } from './publication-comment-record.interface.js'
import { type PublicationRecord } from './publication-record.interface.js'
import { type PublicationSummaryRecord } from './publication-summary-record.interface.js'
import { MAX_SCRIPT_SOURCE_LENGTH } from './script-service.js'
import { type SymbolFollowRecord } from './symbol-follow-record.interface.js'

const TRENDING_WINDOW_SECONDS = 14 * 24 * 60 * 60
const MAX_FEED_LIMIT = 100

function authorNameOf(user: UserEntity): string {
  if (user.displayName !== null && user.displayName.trim() !== '') {
    return user.displayName
  }
  const local = user.email.split('@')[0]
  return local === undefined || local === '' ? user.email : local
}

function symbolsOf(row: PublicationEntity): readonly string[] {
  return row.symbols === '' ? [] : row.symbols.split(',')
}

function notFound(): HttpProblem {
  return new HttpProblem(404, 'Publication Not Found', 'No public publication with this id exists.')
}

@injectable()
export class CommunityService {
  private readonly _db: Database
  private readonly _adminEmails: ReadonlySet<string>

  constructor(
    @inject(DATABASE) db: Database,
    @inject(ADMIN_EMAILS) adminEmails: readonly string[] = [],
  ) {
    this._db = db
    this._adminEmails = new Set(adminEmails.map((email) => email.toLowerCase()))
  }

  // ---------------------------------------------------------- publish

  async publish(
    userId: number,
    input: {
      readonly scriptId: number
      readonly title: string
      readonly description: string
      readonly symbols: readonly string[]
      readonly licenceNote: string
      readonly originalAuthor: string | undefined
    },
  ): Promise<Result<PublicationRecord, HttpProblem>> {
    const script = await this._db
      .getRepository(ScriptEntity)
      .findOne({ where: { id: input.scriptId, userId } })
    if (script === null) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    const existing = await this._publications().findOne({ where: { scriptId: input.scriptId } })
    if (existing !== null) {
      return err(
        new HttpProblem(
          409,
          'Already Published',
          'This script is already published; change it through an update with release notes instead.',
        ),
      )
    }
    const now = epochSecondsNow()
    const row = await this._publications().save({
      userId,
      scriptId: script.id,
      title: input.title,
      description: input.description,
      kind: scriptKindOf(script.source) ?? null,
      source: script.source,
      symbols: input.symbols.join(','),
      licenceNote: input.licenceNote,
      originalAuthor: input.originalAuthor ?? null,
      editorsPick: 0,
      hidden: 0,
      publishedAt: now,
      updatedAt: now,
    })
    const detail = await this.detail(row.id, userId)
    if (!detail.ok) {
      return detail
    }
    return ok(detail.value)
  }

  /**
   * Direct edits live inside the 15-minute window after publishing
   * (title, description, symbol tags). After it, the publication is
   * the public record: source changes travel as updates with release
   * notes, and text edits are refused with the reason named.
   */
  async edit(
    userId: number,
    publicationId: number,
    input: {
      readonly title: string
      readonly description: string
      readonly symbols: readonly string[]
    },
  ): Promise<Result<PublicationRecord, HttpProblem>> {
    const row = await this._ownedPublication(userId, publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    if (!this._withinEditWindow(row)) {
      return err(
        new HttpProblem(
          400,
          'Edit Window Closed',
          `A publication can be edited directly for ${PUBLICATION_EDIT_WINDOW_MINUTES} minutes after publishing; after that, ship an update with release notes.`,
        ),
      )
    }
    await this._publications().save({
      ...row,
      title: input.title,
      description: input.description,
      symbols: input.symbols.join(','),
      updatedAt: epochSecondsNow(),
    })
    const detail = await this.detail(publicationId, userId)
    if (!detail.ok) {
      return detail
    }
    return ok(detail.value)
  }

  /** An update: new source plus a public release note. The version
   * row is the change history the script page renders. */
  async update(
    userId: number,
    publicationId: number,
    input: { readonly source: string; readonly releaseNote: string },
  ): Promise<Result<PublicationRecord, HttpProblem>> {
    const row = await this._ownedPublication(userId, publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    if (input.source.length > MAX_SCRIPT_SOURCE_LENGTH) {
      return err(
        new HttpProblem(
          400,
          'Invalid Script Source',
          `The script source must be 1 to ${MAX_SCRIPT_SOURCE_LENGTH} characters.`,
        ),
      )
    }
    const now = epochSecondsNow()
    await this._publications().save({
      ...row,
      source: input.source,
      kind: scriptKindOf(input.source) ?? null,
      updatedAt: now,
    })
    await this._versions().save({ publicationId, note: input.releaseNote, createdAt: now })
    const detail = await this.detail(publicationId, userId)
    if (!detail.ok) {
      return detail
    }
    return ok(detail.value)
  }

  async remove(userId: number, publicationId: number): Promise<Result<void, HttpProblem>> {
    const row = await this._ownedPublication(userId, publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    await this._boosts().delete({ publicationId })
    await this._comments().delete({ publicationId })
    await this._versions().delete({ publicationId })
    await this._reports().delete({ publicationId })
    await this._publications().delete({ id: publicationId })
    return ok(undefined)
  }

  // ------------------------------------------------------------ reads

  async feed(
    request: FeedRequest,
    callerId: number | undefined,
  ): Promise<readonly PublicationSummaryRecord[]> {
    const limit = Math.min(Math.max(request.limit, 1), MAX_FEED_LIMIT)
    let rows = await this._publications().find({ where: { hidden: 0 } })
    if (request.symbol !== undefined) {
      rows = rows.filter((row) => symbolsOf(row).includes(request.symbol as string))
    }
    if (request.onlySymbols !== undefined) {
      const wanted = new Set(request.onlySymbols)
      rows = rows.filter((row) => symbolsOf(row).some((symbol) => wanted.has(symbol)))
    }
    const summaries = await this._summaries(rows, callerId)
    const sorted = [...summaries]
    if (request.sort === 'top') {
      sorted.sort((a, b) => b.boosts - a.boosts || b.id - a.id)
    } else if (request.sort === 'trending') {
      const recent = await this._recentBoostCounts(
        rows.map((row) => row.id),
        Math.floor(Date.now() / 1000) - TRENDING_WINDOW_SECONDS,
      )
      sorted.sort(
        (a, b) =>
          (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) || b.boosts - a.boosts || b.id - a.id,
      )
    } else {
      sorted.sort((a, b) => b.id - a.id)
    }
    return sorted.slice(0, limit)
  }

  /** The Editors' Picks shelf: the curated flag, most boosted first. */
  async picks(callerId: number | undefined): Promise<readonly PublicationSummaryRecord[]> {
    const rows = await this._publications().find({ where: { hidden: 0, editorsPick: 1 } })
    const summaries = await this._summaries(rows, callerId)
    return [...summaries].sort((a, b) => b.boosts - a.boosts || b.id - a.id)
  }

  async detail(
    publicationId: number,
    callerId: number | undefined,
  ): Promise<Result<PublicationRecord, HttpProblem>> {
    const row = await this._publications().findOne({ where: { id: publicationId } })
    if (row === null || (row.hidden === 1 && row.userId !== callerId)) {
      return err(notFound())
    }
    // A public read of the page counts as a view — except the
    // author's own reads, which include the internal detail calls
    // after publish, edit and update (they pass the author's id), so
    // working on your own publication never inflates its count.
    let views = row.views
    if (callerId !== row.userId) {
      await this._publications().increment({ id: publicationId }, 'views', 1)
      views += 1
    }
    const summaries = await this._summaries([row], callerId)
    const summary = summaries[0]
    if (summary === undefined) {
      return err(notFound())
    }
    const versionRows = await this._versions().find({
      where: { publicationId },
      order: { id: 'DESC' },
    })
    return ok({
      ...summary,
      scriptId: row.scriptId,
      source: row.source,
      views,
      versions: versionRows.map((version) => ({
        id: version.id,
        note: version.note,
        createdAt: version.createdAt,
      })),
    })
  }

  /** The caller's own publication of one of their scripts, if one
   * exists: how the editor learns whether the script on screen is
   * already published (and so offers an update instead of a second
   * publication). Only the owner's own row can match — the lookup is
   * scoped by user id, never a window into other authors' scripts. */
  async publicationForScript(
    userId: number,
    scriptId: number,
  ): Promise<PublicationRecord | undefined> {
    const row = await this._publications().findOne({ where: { scriptId, userId } })
    if (row === null) {
      return undefined
    }
    const detail = await this.detail(row.id, userId)
    return detail.ok ? detail.value : undefined
  }

  async profile(
    authorId: number,
    callerId: number | undefined,
  ): Promise<Result<AuthorPage, HttpProblem>> {
    const user = await this._users().findOne({ where: { id: authorId } })
    if (user === null) {
      return err(new HttpProblem(404, 'Author Not Found', 'No author with this id exists.'))
    }
    const rows = await this._publications().find({ where: { userId: authorId, hidden: 0 } })
    const summaries = await this._summaries(rows, callerId)
    const totalBoosts = summaries.reduce((sum, summary) => sum + summary.boosts, 0)
    return ok({
      profile: {
        id: user.id,
        name: authorNameOf(user),
        memberSince: user.createdAt,
        scriptCount: summaries.length,
        totalBoosts,
      },
      scripts: [...summaries].sort((a, b) => b.id - a.id),
    })
  }

  async search(
    query: string,
    callerId: number | undefined,
  ): Promise<Result<CommunitySearchResult, HttpProblem>> {
    const needle = query.trim().toLowerCase()
    if (needle.length < 1 || needle.length > 64) {
      return err(
        new HttpProblem(400, 'Invalid Query', 'Query parameter q must be 1 to 64 characters.'),
      )
    }
    const rows = await this._publications().find({ where: { hidden: 0 } })
    // Author names are first-class search entities: a publication
    // matches when its author's name matches, not only when the
    // script's own text does — searching an author must surface every
    // script they published (the LuxAlgo lesson: on TradingView,
    // searching the author finds none of their own scripts).
    const names = await this._authorNames(rows.map((row) => row.userId))
    const matched = rows.filter(
      (row) =>
        row.title.toLowerCase().includes(needle) ||
        row.description.toLowerCase().includes(needle) ||
        (row.originalAuthor !== null && row.originalAuthor.toLowerCase().includes(needle)) ||
        (names.get(row.userId) ?? '').toLowerCase().includes(needle),
    )
    const summaries = await this._summaries(matched, callerId)
    const users = await this._users().find()
    const authors: AuthorProfileRecord[] = []
    for (const user of users) {
      if (!authorNameOf(user).toLowerCase().includes(needle)) {
        continue
      }
      const page = await this.profile(user.id, callerId)
      if (page.ok && page.value.profile.scriptCount > 0) {
        authors.push(page.value.profile)
      }
    }
    return ok({
      publications: [...summaries].sort((a, b) => b.boosts - a.boosts || b.id - a.id).slice(0, 30),
      authors: authors.slice(0, 20),
    })
  }

  /** The public catalogue for the sitemap: every visible
   * publication and every author with at least one, so external
   * search engines can land on script and author pages directly. */
  async sitemapEntries(): Promise<{
    readonly publications: readonly { readonly id: number; readonly updatedAt: string }[]
    readonly authors: readonly number[]
  }> {
    const rows = await this._publications().find({
      where: { hidden: 0 },
      order: { id: 'ASC' },
    })
    return {
      publications: rows.map((row) => ({ id: row.id, updatedAt: row.updatedAt })),
      authors: [...new Set(rows.map((row) => row.userId))],
    }
  }

  // ----------------------------------------------------------- boosts

  async toggleBoost(
    userId: number,
    publicationId: number,
  ): Promise<Result<BoostOutcome, HttpProblem>> {
    const row = await this._visiblePublication(publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    const existing = await this._boosts().findOne({ where: { publicationId, userId } })
    if (existing !== null) {
      await this._boosts().delete({ id: existing.id })
    } else {
      await this._boosts().save({ publicationId, userId, createdAt: epochSecondsNow() })
    }
    const boosts = await this._boosts().count({ where: { publicationId } })
    return ok({ publicationId, boosts, boosted: existing === null })
  }

  // --------------------------------------------------------- comments

  async listComments(
    publicationId: number,
    page: PageRequest,
  ): Promise<Result<Page<PublicationCommentRecord>, HttpProblem>> {
    const row = await this._visiblePublication(publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    const where: FindOptionsWhere<PublicationCommentEntity> = { publicationId }
    if (page.cursor !== undefined) {
      where.id = LessThan(page.cursor)
    }
    const rows = await this._comments().find({
      where,
      order: { id: 'DESC' },
      take: page.limit + 1,
    })
    const names = await this._authorNames(rows.map((comment) => comment.userId))
    const cut = cutPage(rows, page.limit)
    return ok({
      items: cut.items.map((comment) => ({
        id: comment.id,
        publicationId: comment.publicationId,
        authorId: comment.userId,
        authorName: names.get(comment.userId) ?? '',
        body: comment.body,
        createdAt: comment.createdAt,
      })),
      nextCursor: cut.nextCursor,
    })
  }

  async addComment(
    userId: number,
    publicationId: number,
    body: string,
  ): Promise<Result<PublicationCommentRecord, HttpProblem>> {
    const row = await this._visiblePublication(publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    const saved = await this._comments().save({
      publicationId,
      userId,
      body,
      createdAt: epochSecondsNow(),
    })
    const names = await this._authorNames([userId])
    return ok({
      id: saved.id,
      publicationId,
      authorId: userId,
      authorName: names.get(userId) ?? '',
      body: saved.body,
      createdAt: saved.createdAt,
    })
  }

  // -------------------------------------------------------- moderation

  async report(
    userId: number,
    publicationId: number,
    reason: string,
  ): Promise<Result<void, HttpProblem>> {
    const row = await this._visiblePublication(publicationId)
    if (row === undefined) {
      return err(notFound())
    }
    await this._reports().save({ publicationId, userId, reason, createdAt: epochSecondsNow() })
    return ok(undefined)
  }

  async listReports(
    callerId: number,
  ): Promise<Result<readonly CommunityReportRecord[], HttpProblem>> {
    const admin = await this._requireAdmin(callerId)
    if (!admin.ok) {
      return admin
    }
    const rows = await this._reports().find({ order: { id: 'DESC' }, take: 100 })
    const names = await this._authorNames(rows.map((report) => report.userId))
    const publications = await this._publications().find({
      where: { id: In(rows.map((report) => report.publicationId)) },
    })
    const titles = new Map(publications.map((publication) => [publication.id, publication.title]))
    return ok(
      rows.map((report) => ({
        id: report.id,
        publicationId: report.publicationId,
        publicationTitle: titles.get(report.publicationId) ?? '',
        reporterId: report.userId,
        reporterName: names.get(report.userId) ?? '',
        reason: report.reason,
        createdAt: report.createdAt,
      })),
    )
  }

  async setHidden(
    callerId: number,
    publicationId: number,
    hidden: boolean,
  ): Promise<Result<void, HttpProblem>> {
    const admin = await this._requireAdmin(callerId)
    if (!admin.ok) {
      return admin
    }
    const row = await this._publications().findOne({ where: { id: publicationId } })
    if (row === null) {
      return err(notFound())
    }
    await this._publications().save({ ...row, hidden: hidden ? 1 : 0 })
    return ok(undefined)
  }

  // ----------------------------------------------------------- follows

  async listFollows(userId: number): Promise<readonly SymbolFollowRecord[]> {
    const rows = await this._follows().find({ where: { userId }, order: { id: 'DESC' } })
    return rows.map((row) => ({ id: row.id, symbolId: row.symbolId, createdAt: row.createdAt }))
  }

  async follow(userId: number, symbolId: string): Promise<Result<SymbolFollowRecord, HttpProblem>> {
    const existing = await this._follows().findOne({ where: { userId, symbolId } })
    if (existing !== null) {
      return ok({ id: existing.id, symbolId: existing.symbolId, createdAt: existing.createdAt })
    }
    const saved = await this._follows().save({ userId, symbolId, createdAt: epochSecondsNow() })
    return ok({ id: saved.id, symbolId: saved.symbolId, createdAt: saved.createdAt })
  }

  async unfollow(userId: number, followId: number): Promise<Result<void, HttpProblem>> {
    const deleted = await this._follows().delete({ id: followId, userId })
    if (!deleted.affected) {
      return err(new HttpProblem(404, 'Follow Not Found', 'No symbol follow with this id exists.'))
    }
    return ok(undefined)
  }

  async followedSymbols(userId: number): Promise<readonly string[]> {
    const rows = await this._follows().find({ where: { userId } })
    return rows.map((row) => row.symbolId)
  }

  // ------------------------------------------------------------ helpers

  private _withinEditWindow(row: PublicationEntity): boolean {
    const published = Number(row.publishedAt)
    return Math.floor(Date.now() / 1000) - published <= PUBLICATION_EDIT_WINDOW_MINUTES * 60
  }

  private async _ownedPublication(
    userId: number,
    publicationId: number,
  ): Promise<PublicationEntity | undefined> {
    const row = await this._publications().findOne({ where: { id: publicationId, userId } })
    return row ?? undefined
  }

  private async _visiblePublication(publicationId: number): Promise<PublicationEntity | undefined> {
    const row = await this._publications().findOne({ where: { id: publicationId, hidden: 0 } })
    return row ?? undefined
  }

  private async _requireAdmin(callerId: number): Promise<Result<void, HttpProblem>> {
    const user = await this._users().findOne({ where: { id: callerId } })
    if (user === null || !this._adminEmails.has(user.email.toLowerCase())) {
      return err(
        new HttpProblem(403, 'Admin Only', 'The moderation queue is limited to operators.'),
      )
    }
    return ok(undefined)
  }

  /** Summaries for a set of publication rows, with every count and
   * the caller's own boost state derived in batch — one count query
   * per kind, never one per row. */
  private async _summaries(
    rows: readonly PublicationEntity[],
    callerId: number | undefined,
  ): Promise<readonly PublicationSummaryRecord[]> {
    if (rows.length === 0) {
      return []
    }
    const ids = rows.map((row) => row.id)
    const names = await this._authorNames(rows.map((row) => row.userId))
    const boostCounts = await this._countByPublication(this._boosts(), ids)
    const commentCounts = await this._countByPublication(this._comments(), ids)
    const mine =
      callerId === undefined
        ? new Set<number>()
        : new Set(
            (
              await this._boosts().find({
                where: { userId: callerId, publicationId: In(ids) },
                select: { publicationId: true },
              })
            ).map((boost) => boost.publicationId),
          )
    return rows.map((row) => ({
      id: row.id,
      authorId: row.userId,
      authorName: names.get(row.userId) ?? '',
      title: row.title,
      description: row.description,
      kind: row.kind === 'indicator' || row.kind === 'strategy' ? row.kind : undefined,
      symbols: symbolsOf(row),
      licenceNote: row.licenceNote,
      originalAuthor: row.originalAuthor ?? undefined,
      editorsPick: row.editorsPick === 1,
      boosts: boostCounts.get(row.id) ?? 0,
      comments: commentCounts.get(row.id) ?? 0,
      boostedByMe: mine.has(row.id),
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
    }))
  }

  private async _countByPublication(
    repo: Repository<ScriptBoostEntity> | Repository<PublicationCommentEntity>,
    publicationIds: readonly number[],
  ): Promise<Map<number, number>> {
    const rows = await repo
      .createQueryBuilder('row')
      .select('row.fk_publication_id', 'publicationId')
      .addSelect('COUNT(*)', 'count')
      .where('row.fk_publication_id IN (:...ids)', { ids: [...publicationIds] })
      .groupBy('row.fk_publication_id')
      .getRawMany<{ publicationId: number; count: number }>()
    return new Map(rows.map((row) => [Number(row.publicationId), Number(row.count)]))
  }

  private async _recentBoostCounts(
    publicationIds: readonly number[],
    sinceEpochSeconds: number,
  ): Promise<Map<number, number>> {
    if (publicationIds.length === 0) {
      return new Map()
    }
    const rows = await this._boosts()
      .createQueryBuilder('boost')
      .select('boost.fk_publication_id', 'publicationId')
      .addSelect('COUNT(*)', 'count')
      .where('boost.fk_publication_id IN (:...ids)', { ids: [...publicationIds] })
      .andWhere('CAST(boost.created_at AS INTEGER) >= :since', { since: sinceEpochSeconds })
      .groupBy('boost.fk_publication_id')
      .getRawMany<{ publicationId: number; count: number }>()
    return new Map(rows.map((row) => [Number(row.publicationId), Number(row.count)]))
  }

  private async _authorNames(userIds: readonly number[]): Promise<Map<number, string>> {
    const unique = [...new Set(userIds)]
    if (unique.length === 0) {
      return new Map()
    }
    const users = await this._users().find({ where: { id: In(unique) } })
    return new Map(users.map((user) => [user.id, authorNameOf(user)]))
  }

  private _publications(): Repository<PublicationEntity> {
    return this._db.getRepository(PublicationEntity)
  }

  private _versions(): Repository<PublicationVersionEntity> {
    return this._db.getRepository(PublicationVersionEntity)
  }

  private _boosts(): Repository<ScriptBoostEntity> {
    return this._db.getRepository(ScriptBoostEntity)
  }

  private _comments(): Repository<PublicationCommentEntity> {
    return this._db.getRepository(PublicationCommentEntity)
  }

  private _reports(): Repository<CommunityReportEntity> {
    return this._db.getRepository(CommunityReportEntity)
  }

  private _follows(): Repository<SymbolFollowEntity> {
    return this._db.getRepository(SymbolFollowEntity)
  }

  private _users(): Repository<UserEntity> {
    return this._db.getRepository(UserEntity)
  }
}
