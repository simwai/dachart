import { z } from 'zod'

import {
  authorProfileViewSchema,
  boostToggleResponseSchema,
  commentListResponseSchema,
  communityReportViewSchema,
  communitySearchResponseSchema,
  publicationCommentViewSchema,
  publicationFeedResponseSchema,
  publicationSummaryViewSchema,
  publicationViewSchema,
  symbolFollowListResponseSchema,
  symbolFollowViewSchema,
} from '@dachart/shared/community.js'
import { deleteJson, getJson, patchJson, postJson } from './http-client'

// The community API client. Reads are public (no token needed, the
// session token rides along when present so boostedByMe and the
// Following scope resolve); writes always carry the session token —
// the store refuses to call them signed out.

const authorPageSchema = z.object({
  profile: authorProfileViewSchema,
  scripts: z.array(publicationSummaryViewSchema).readonly(),
})

export type AuthorPageView = z.infer<typeof authorPageSchema>

const emptyBodySchema = z.object({})
const picksSchema = z.array(publicationSummaryViewSchema).readonly()
const reportsSchema = z.array(communityReportViewSchema).readonly()

export const communityClient = {
  feed: (
    token: string | undefined,
    params: { sort: string; scope?: string; symbol?: string; limit?: number },
  ) => {
    const query = new URLSearchParams({ sort: params.sort })
    if (params.scope !== undefined) {
      query.set('scope', params.scope)
    }
    if (params.symbol !== undefined) {
      query.set('symbol', params.symbol)
    }
    if (params.limit !== undefined) {
      query.set('limit', String(params.limit))
    }
    return getJson(`/community/feed?${query.toString()}`, publicationFeedResponseSchema, token)
  },
  picks: (token: string | undefined) => getJson('/community/picks', picksSchema, token),
  detail: (token: string | undefined, id: string) =>
    getJson(`/community/publications/${encodeURIComponent(id)}`, publicationViewSchema, token),
  byScript: (token: string, scriptId: string) =>
    getJson(
      `/community/publications/by-script/${encodeURIComponent(scriptId)}`,
      publicationViewSchema,
      token,
    ),
  publish: (
    token: string,
    body: {
      scriptId: string
      title: string
      description: string
      symbols: string[]
      licenceNote: string
      originalAuthor?: string
    },
  ) => postJson('/community/publications', body, publicationViewSchema, token),
  edit: (
    token: string,
    id: string,
    body: { title: string; description: string; symbols: string[] },
  ) =>
    patchJson(
      `/community/publications/${encodeURIComponent(id)}`,
      body,
      publicationViewSchema,
      token,
    ),
  update: (token: string, id: string, body: { source: string; releaseNote: string }) =>
    postJson(
      `/community/publications/${encodeURIComponent(id)}/updates`,
      body,
      publicationViewSchema,
      token,
    ),
  remove: (token: string, id: string) =>
    deleteJson(`/community/publications/${encodeURIComponent(id)}`, token),
  toggleBoost: (token: string, id: string) =>
    postJson(
      `/community/publications/${encodeURIComponent(id)}/boost`,
      {},
      boostToggleResponseSchema,
      token,
    ),
  comments: (token: string | undefined, id: string, cursor?: string) => {
    const query = cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`
    return getJson(
      `/community/publications/${encodeURIComponent(id)}/comments${query}`,
      commentListResponseSchema,
      token,
    )
  },
  addComment: (token: string, id: string, body: string) =>
    postJson(
      `/community/publications/${encodeURIComponent(id)}/comments`,
      { body },
      publicationCommentViewSchema,
      token,
    ),
  report: (token: string, id: string, reason: string) =>
    postJson(
      `/community/publications/${encodeURIComponent(id)}/reports`,
      { reason },
      emptyBodySchema,
      token,
    ),
  reports: (token: string) => getJson('/community/reports', reportsSchema, token),
  hide: (token: string, id: string) =>
    postJson(`/community/publications/${encodeURIComponent(id)}/hide`, {}, emptyBodySchema, token),
  unhide: (token: string, id: string) =>
    postJson(
      `/community/publications/${encodeURIComponent(id)}/unhide`,
      {},
      emptyBodySchema,
      token,
    ),
  author: (token: string | undefined, id: string) =>
    getJson(`/community/authors/${encodeURIComponent(id)}`, authorPageSchema, token),
  search: (token: string | undefined, query: string) =>
    getJson(
      `/community/search?q=${encodeURIComponent(query)}`,
      communitySearchResponseSchema,
      token,
    ),
  follows: (token: string) => getJson('/community/follows', symbolFollowListResponseSchema, token),
  follow: (token: string, symbolId: string) =>
    postJson('/community/follows', { symbolId }, symbolFollowViewSchema, token),
  unfollow: (token: string, followId: string) =>
    deleteJson(`/community/follows/${encodeURIComponent(followId)}`, token),
}

/** The app is served under /app/ in production and at the root in
 * development; library links follow whichever prefix the current
 * page already carries so they work in both. */
export function libraryHref(suffix: string): string {
  const prefix = window.location.pathname.startsWith('/app/') ? '/app' : ''
  return `${prefix}/library${suffix}`
}

const LIBRARY_PATH_PATTERN = /^\/(?:app\/)?library(?:\/(script|author)\/(\d+))?(\/rules)?\/?$/

export interface LibraryRoute {
  readonly kind: 'feed' | 'script' | 'author' | 'rules'
  readonly id?: string
}

export function libraryRouteFromPath(pathname: string): LibraryRoute | undefined {
  const match = LIBRARY_PATH_PATTERN.exec(pathname)
  if (match === null) {
    return undefined
  }
  if (match[3] !== undefined) {
    return { kind: 'rules' }
  }
  if (match[1] === 'script' && match[2] !== undefined) {
    return { kind: 'script', id: match[2] }
  }
  if (match[1] === 'author' && match[2] !== undefined) {
    return { kind: 'author', id: match[2] }
  }
  return { kind: 'feed' }
}
