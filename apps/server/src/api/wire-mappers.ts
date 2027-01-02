import type { Context } from 'hono'

import { type AlertTriggerView } from '@dachart/shared/alert-trigger-view.interface.js'
import { type AlertView } from '@dachart/shared/alert-view.interface.js'
import { type AuthResponse } from '@dachart/shared/auth-response.interface.js'
import { type DrawingsResponse } from '@dachart/shared/drawings-response.interface.js'
import { type FeedbackView } from '@dachart/shared/feedback-view.interface.js'
import { type LayoutView } from '@dachart/shared/layout-view.interface.js'
import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'
import { type CommunityBestView } from '@dachart/shared/community-best-view.interface.js'
import { type CommunityOutcome } from '@dachart/shared/community-outcome.type.js'
import { type ScriptAlertTriggerView } from '@dachart/shared/script-alert-trigger-view.interface.js'
import { type ScriptAlertView } from '@dachart/shared/script-alert-view.interface.js'
import { type ScriptView } from '@dachart/shared/script-view.interface.js'
import { type UserView } from '@dachart/shared/user-view.interface.js'
import { type WatchlistItemView } from '@dachart/shared/watchlist-item-view.interface.js'
import { type AuthorProfileView } from '@dachart/shared/author-profile-view.interface.js'
import { type CommunityReportView } from '@dachart/shared/community-report-view.interface.js'
import { type PublicationCommentView } from '@dachart/shared/publication-comment-view.interface.js'
import { type PublicationSummaryView } from '@dachart/shared/publication-summary-view.interface.js'
import { type PublicationView } from '@dachart/shared/publication-view.interface.js'
import { type SymbolFollowView } from '@dachart/shared/symbol-follow-view.interface.js'
import { PUBLICATION_EDIT_WINDOW_MINUTES } from '@dachart/shared/community.js'
import { resolveShareBaseUrl, shareUrlFor } from '@dachart/shared/share.js'
import { type ShareLinkView } from '@dachart/shared/share-link-view.interface.js'
import { type AuthRecord } from '../auth/auth-record.interface.js'
import { type UserRecord } from '../auth/user-record.interface.js'
import { HttpProblem } from '../http/http-problem.js'
import { type AlertTriggerRecord } from '../workspace/alert-trigger-record.interface.js'
import { type PriceAlertRecord } from '../workspace/price-alert-record.interface.js'
import { type DrawingsRecord } from '../workspace/drawings-record.interface.js'
import { type FeedbackRecord } from '../workspace/feedback-record.interface.js'
import { type LayoutRecord } from '../workspace/layout-record.interface.js'
import { type ParamSetRecord } from '../workspace/param-set-record.interface.js'
import { type ParamSetRunRecord } from '../workspace/param-set-run-record.interface.js'
import { type CommunityBestRecord } from '../workspace/community-best-record.interface.js'
import { type Page } from '../workspace/page.interface.js'
import { type ScriptAlertRecord } from '../workspace/script-alert-record.interface.js'
import { type ScriptAlertTriggerRecord } from '../workspace/script-alert-trigger-record.interface.js'
import { type ScriptRecord } from '../workspace/script-record.interface.js'
import { type ShareLinkRecord } from '../workspace/share-link-record.interface.js'
import { type WatchlistItemRecord } from '../workspace/watchlist-item-record.interface.js'
import { type AuthorProfileRecord } from '../workspace/author-profile-record.interface.js'
import { type CommunityReportRecord } from '../workspace/community-report-record.interface.js'
import { type PublicationCommentRecord } from '../workspace/publication-comment-record.interface.js'
import { type PublicationRecord } from '../workspace/publication-record.interface.js'
import { type PublicationSummaryRecord } from '../workspace/publication-summary-record.interface.js'
import { type SymbolFollowRecord } from '../workspace/symbol-follow-record.interface.js'
import { type ApiDependencies } from './api-dependencies.interface.js'

export function userToWire(record: UserRecord): UserView {
  return {
    id: String(record.id),
    email: record.email,
    isAdmin: record.isAdmin,
    communityBestOptOut: record.communityBestOptOut,
  }
}

export function feedbackToWire(record: FeedbackRecord): FeedbackView {
  return {
    id: String(record.id),
    category: record.category,
    email: record.email,
    message: record.message,
    createdAt: record.createdAt,
  }
}

export function authToWire(record: AuthRecord): AuthResponse {
  return {
    accessToken: record.accessToken,
    tokenType: record.tokenType,
    expiresIn: record.expiresIn,
    user: userToWire(record.user),
  }
}

export function layoutToWire(record: LayoutRecord): LayoutView {
  return { ...record, id: String(record.id) }
}

export function paramSetRunToWire(
  record: ParamSetRunRecord,
  communityOutcome?: CommunityOutcome,
): ParamSetRunView {
  return {
    ...record,
    id: String(record.id),
    ...(communityOutcome === undefined ? {} : { communityOutcome }),
  }
}

export function communityBestToWire(record: CommunityBestRecord): CommunityBestView {
  return { ...record }
}

export function paramSetToWire(record: ParamSetRecord): ParamSetView {
  return { ...record, id: String(record.id) }
}

export function drawingsToWire(record: DrawingsRecord): DrawingsResponse {
  return { layoutId: String(record.layoutId), drawings: record.drawings }
}

export function scriptToWire(record: ScriptRecord): ScriptView {
  return { ...record, id: String(record.id) }
}

export function watchlistItemToWire(record: WatchlistItemRecord): WatchlistItemView {
  return { ...record, id: String(record.id) }
}

export function alertToWire(record: PriceAlertRecord): AlertView {
  return { ...record, id: String(record.id) }
}

export function alertTriggerToWire(record: AlertTriggerRecord): AlertTriggerView {
  return { ...record, id: String(record.id), alertId: String(record.alertId) }
}

export function scriptAlertToWire(record: ScriptAlertRecord): ScriptAlertView {
  return {
    id: String(record.id),
    scriptId: String(record.scriptId),
    scriptName: record.scriptName,
    symbolId: record.symbolId,
    timeframe: record.timeframe,
    conditionTitle: record.conditionTitle,
    active: record.active,
    createdAt: record.createdAt,
    lastTriggeredAt: record.lastTriggeredAt,
  }
}

export function scriptAlertTriggerToWire(record: ScriptAlertTriggerRecord): ScriptAlertTriggerView {
  return { ...record, id: String(record.id), alertId: String(record.alertId) }
}

export function shareBaseUrl(deps: ApiDependencies, c: Context): string | undefined {
  return resolveShareBaseUrl({
    publicBaseUrl: deps.publicBaseUrl,
    origin: c.req.header('origin'),
    forwardedProto: c.req.header('x-forwarded-proto'),
    host: c.req.header('host'),
  })
}

export function shareLinkToWire(
  deps: ApiDependencies,
  c: Context,
  record: ShareLinkRecord,
  token?: string,
): ShareLinkView {
  const base = token === undefined ? undefined : shareBaseUrl(deps, c)
  return {
    id: String(record.id),
    url:
      token === undefined
        ? null
        : base === undefined
          ? `/share/${token}`
          : shareUrlFor(base, token),
    createdAt: record.createdAt,
    revokedAt: record.revokedAt,
  }
}

export function shareNotFound(): HttpProblem {
  return new HttpProblem(404, 'Share Not Found', 'This share link is not active.')
}

export function encodeCursor(id: number): string {
  return Buffer.from(String(id), 'utf8').toString('base64url')
}

export function pageToWire<T, W>(
  page: Page<T>,
  map: (item: T) => W,
): { data: W[]; nextCursor: string | null } {
  return {
    data: page.items.map(map),
    nextCursor: page.nextCursor === null ? null : encodeCursor(page.nextCursor),
  }
}

export function publicationSummaryToWire(record: PublicationSummaryRecord): PublicationSummaryView {
  return {
    id: String(record.id),
    authorId: String(record.authorId),
    authorName: record.authorName,
    title: record.title,
    description: record.description,
    kind: record.kind,
    symbols: record.symbols,
    licenceNote: record.licenceNote,
    originalAuthor: record.originalAuthor,
    editorsPick: record.editorsPick,
    boosts: record.boosts,
    comments: record.comments,
    boostedByMe: record.boostedByMe,
    publishedAt: record.publishedAt,
    updatedAt: record.updatedAt,
  }
}

export function publicationToWire(
  record: PublicationRecord,
  callerId: number | undefined,
): PublicationView {
  return {
    ...publicationSummaryToWire(record),
    source: record.source,
    versions: record.versions.map((version) => ({
      id: String(version.id),
      note: version.note,
      createdAt: version.createdAt,
    })),
    editableUntil: String(Number(record.publishedAt) + PUBLICATION_EDIT_WINDOW_MINUTES * 60),
    mine: callerId !== undefined && callerId === record.authorId,
    views: record.views,
    // The author's own script id rides along for the author only:
    // their "open in editor" lands on their saved script, while a
    // reader's fork works from the published source alone.
    ...(callerId !== undefined && callerId === record.authorId
      ? { scriptId: String(record.scriptId) }
      : {}),
  }
}

export function publicationCommentToWire(record: PublicationCommentRecord): PublicationCommentView {
  return {
    id: String(record.id),
    publicationId: String(record.publicationId),
    authorId: String(record.authorId),
    authorName: record.authorName,
    body: record.body,
    createdAt: record.createdAt,
  }
}

export function authorProfileToWire(record: AuthorProfileRecord): AuthorProfileView {
  return {
    id: String(record.id),
    name: record.name,
    memberSince: record.memberSince,
    scriptCount: record.scriptCount,
    totalBoosts: record.totalBoosts,
  }
}

export function communityReportToWire(record: CommunityReportRecord): CommunityReportView {
  return {
    id: String(record.id),
    publicationId: String(record.publicationId),
    publicationTitle: record.publicationTitle,
    reporterId: String(record.reporterId),
    reporterName: record.reporterName,
    reason: record.reason,
    createdAt: record.createdAt,
  }
}

export function symbolFollowToWire(record: SymbolFollowRecord): SymbolFollowView {
  return { id: String(record.id), symbolId: record.symbolId, createdAt: record.createdAt }
}
