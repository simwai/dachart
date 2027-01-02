import { z } from 'zod'

import { type AuthorProfileView } from './author-profile-view.interface.js'
import { type BoostToggleResponse } from './boost-toggle-response.interface.js'
import { type CommunitySearchResponse } from './community-search-response.interface.js'
import { type ListResponse } from './list-response.interface.js'
import { type PublicationCommentView } from './publication-comment-view.interface.js'
import { type PublicationSummaryView } from './publication-summary-view.interface.js'
import { type PublicationVersionView } from './publication-version-view.interface.js'
import { type PublicationView } from './publication-view.interface.js'
import { type SymbolFollowView } from './symbol-follow-view.interface.js'

// The community wire contract. Publications are public and open-source
// in v1 — the two TradingView axes (privacy, visibility) exist in the
// model only as the fixed v1 reading of them, so no request carries
// them until a second reading is actually built.

/** Minutes after publishing during which the author may still edit a
 * publication directly; afterwards changes travel as updates with
 * release notes (the TradingView rule, copied on purpose). */
export const PUBLICATION_EDIT_WINDOW_MINUTES = 15

export const MAX_PUBLICATION_TITLE_LENGTH = 120
export const MAX_PUBLICATION_DESCRIPTION_LENGTH = 5000
export const MAX_PUBLICATION_SYMBOLS = 5
export const MAX_COMMENT_LENGTH = 2000
export const MAX_RELEASE_NOTE_LENGTH = 1000

const scriptKindSchema = z.enum(['strategy', 'indicator'])

export const publicationVersionViewSchema = z.object({
  id: z.string(),
  note: z.string(),
  createdAt: z.string(),
})

export const publicationSummaryViewSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  title: z.string(),
  description: z.string(),
  kind: scriptKindSchema.optional(),
  symbols: z.array(z.string()).readonly(),
  licenceNote: z.string(),
  originalAuthor: z.string().optional(),
  editorsPick: z.boolean(),
  boosts: z.number(),
  comments: z.number(),
  boostedByMe: z.boolean(),
  publishedAt: z.string(),
  updatedAt: z.string(),
})

export const publicationViewSchema = publicationSummaryViewSchema.extend({
  source: z.string(),
  versions: z.array(publicationVersionViewSchema).readonly(),
  editableUntil: z.string(),
  mine: z.boolean(),
  views: z.number(),
  scriptId: z.string().optional(),
})

export const publicationCommentViewSchema = z.object({
  id: z.string(),
  publicationId: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  body: z.string(),
  createdAt: z.string(),
})

export const authorProfileViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  memberSince: z.string(),
  scriptCount: z.number(),
  totalBoosts: z.number(),
})

export const boostToggleResponseSchema = z.object({
  publicationId: z.string(),
  boosts: z.number(),
  boosted: z.boolean(),
})

export const symbolFollowViewSchema = z.object({
  id: z.string(),
  symbolId: z.string(),
  createdAt: z.string(),
})

export const communityReportViewSchema = z.object({
  id: z.string(),
  publicationId: z.string(),
  publicationTitle: z.string(),
  reporterId: z.string(),
  reporterName: z.string(),
  reason: z.string(),
  createdAt: z.string(),
})

export const communitySearchResponseSchema = z.object({
  publications: z.array(publicationSummaryViewSchema).readonly(),
  authors: z.array(authorProfileViewSchema).readonly(),
})

export type PublicationFeedResponse = ListResponse<PublicationSummaryView>
export type PublicationListResponse = ListResponse<PublicationSummaryView>
export type CommentListResponse = ListResponse<PublicationCommentView>
export type SymbolFollowListResponse = ListResponse<SymbolFollowView>

export const publicationFeedResponseSchema = z.object({
  data: z.array(publicationSummaryViewSchema),
  nextCursor: z.string().nullable(),
})

export const commentListResponseSchema = z.object({
  data: z.array(publicationCommentViewSchema),
  nextCursor: z.string().nullable(),
})

export const symbolFollowListResponseSchema = z.object({
  data: z.array(symbolFollowViewSchema),
  nextCursor: z.string().nullable(),
})

const idString = z.string().regex(/^\d+$/, 'expected a numeric id')

export const publishPublicationRequestSchema = z.object({
  scriptId: idString,
  title: z.string().min(1).max(MAX_PUBLICATION_TITLE_LENGTH),
  description: z.string().min(1).max(MAX_PUBLICATION_DESCRIPTION_LENGTH),
  symbols: z.array(z.string().min(1).max(40)).max(MAX_PUBLICATION_SYMBOLS).default([]),
  licenceNote: z.string().min(1).max(200),
  originalAuthor: z.string().min(1).max(80).optional(),
})

export type PublishPublicationRequest = z.infer<typeof publishPublicationRequestSchema>

export const editPublicationRequestSchema = z.object({
  title: z.string().min(1).max(MAX_PUBLICATION_TITLE_LENGTH),
  description: z.string().min(1).max(MAX_PUBLICATION_DESCRIPTION_LENGTH),
  symbols: z.array(z.string().min(1).max(40)).max(MAX_PUBLICATION_SYMBOLS).default([]),
})

export type EditPublicationRequest = z.infer<typeof editPublicationRequestSchema>

export const updatePublicationRequestSchema = z.object({
  source: z.string().min(1),
  releaseNote: z.string().min(1).max(MAX_RELEASE_NOTE_LENGTH),
})

export type UpdatePublicationRequest = z.infer<typeof updatePublicationRequestSchema>

export const createCommentRequestSchema = z.object({
  body: z.string().min(1).max(MAX_COMMENT_LENGTH),
})

export type CreateCommentRequest = z.infer<typeof createCommentRequestSchema>

export const createReportRequestSchema = z.object({
  reason: z.string().min(1).max(500),
})

export type CreateReportRequest = z.infer<typeof createReportRequestSchema>

export const followSymbolRequestSchema = z.object({
  symbolId: z.string().min(1).max(60),
})

export type FollowSymbolRequest = z.infer<typeof followSymbolRequestSchema>

// Compile-time drift guards: the zod shapes above are what the web
// client validates against, the view interfaces are what it renders;
// if one moves without the other these assignments stop compiling.
type AssertEqual<A, B> = A extends B ? (B extends A ? true : false) : false
const _summarySchemaMatchesView: AssertEqual<
  z.infer<typeof publicationSummaryViewSchema>,
  PublicationSummaryView
> = true
const _viewSchemaMatchesView: AssertEqual<
  z.infer<typeof publicationViewSchema>,
  PublicationView
> = true
const _commentSchemaMatchesView: AssertEqual<
  z.infer<typeof publicationCommentViewSchema>,
  PublicationCommentView
> = true
const _profileSchemaMatchesView: AssertEqual<
  z.infer<typeof authorProfileViewSchema>,
  AuthorProfileView
> = true
const _boostSchemaMatchesView: AssertEqual<
  z.infer<typeof boostToggleResponseSchema>,
  BoostToggleResponse
> = true
const _followSchemaMatchesView: AssertEqual<
  z.infer<typeof symbolFollowViewSchema>,
  SymbolFollowView
> = true
const _versionSchemaMatchesView: AssertEqual<
  z.infer<typeof publicationVersionViewSchema>,
  PublicationVersionView
> = true
const _searchSchemaMatchesView: AssertEqual<
  z.infer<typeof communitySearchResponseSchema>,
  CommunitySearchResponse
> = true

export const COMMUNITY_SCHEMA_GUARDS = [
  _summarySchemaMatchesView,
  _viewSchemaMatchesView,
  _commentSchemaMatchesView,
  _profileSchemaMatchesView,
  _boostSchemaMatchesView,
  _followSchemaMatchesView,
  _versionSchemaMatchesView,
  _searchSchemaMatchesView,
] as const
