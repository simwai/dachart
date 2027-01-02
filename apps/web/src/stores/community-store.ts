// The community store: the library feed, picks, the open script
// page, author pages, search and the caller's symbol follows. Reads
// work signed out (the library is public); writes check the session
// first and surface the sign-in requirement as an error string the
// views render, instead of failing silently.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { type AuthorProfileView } from '@dachart/shared/author-profile-view.interface.js'
import { type PublicationCommentView } from '@dachart/shared/publication-comment-view.interface.js'
import { type PublicationSummaryView } from '@dachart/shared/publication-summary-view.interface.js'
import { type PublicationView } from '@dachart/shared/publication-view.interface.js'
import { type SymbolFollowView } from '@dachart/shared/symbol-follow-view.interface.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { communityClient, type AuthorPageView } from '../api/community-client'
import { useAuthStore } from './auth-store'
import { type LibrarySort } from './library-sort.type'
import { type LibraryScope } from './library-scope.type'

export const useCommunityStore = defineStore('community', () => {
  const _feed = ref<readonly PublicationSummaryView[]>([])
  const _picks = ref<readonly PublicationSummaryView[]>([])
  const _detail = ref<PublicationView | undefined>(undefined)
  const _comments = ref<readonly PublicationCommentView[]>([])
  const _commentsCursor = ref<string | null>(null)
  const _authorPage = ref<AuthorPageView | undefined>(undefined)
  const _searchResults = ref<
    | { publications: readonly PublicationSummaryView[]; authors: readonly AuthorProfileView[] }
    | undefined
  >(undefined)
  const _follows = ref<readonly SymbolFollowView[]>([])
  const _sort = ref<LibrarySort>('new')
  const _scope = ref<LibraryScope>('all')
  const _loading = ref(false)
  const _error = ref<string | undefined>(undefined)

  const feed = computed(() => _feed.value)
  const picks = computed(() => _picks.value)
  const detail = computed(() => _detail.value)
  const comments = computed(() => _comments.value)
  const commentsCursor = computed(() => _commentsCursor.value)
  const authorPage = computed(() => _authorPage.value)
  const searchResults = computed(() => _searchResults.value)
  const follows = computed(() => _follows.value)
  const sort = computed(() => _sort.value)
  const scope = computed(() => _scope.value)
  const loading = computed(() => _loading.value)
  const error = computed(() => _error.value)

  function _token(): string | undefined {
    return useAuthStore().accessToken ?? undefined
  }

  function _requireToken(): string | undefined {
    const token = _token()
    if (token === undefined) {
      _error.value = 'sign-in-required'
    }
    return token
  }

  async function loadFeed(): Promise<void> {
    _loading.value = true
    _error.value = undefined
    const token = _token()
    const params: { sort: string; scope?: string } = { sort: _sort.value }
    if (_scope.value === 'following') {
      params.scope = 'following'
    }
    const [feedResult, picksResult] = await Promise.all([
      communityClient.feed(token, params),
      communityClient.picks(token),
    ])
    _loading.value = false
    if (!feedResult.ok) {
      _error.value = feedResult.error.message
      return
    }
    _feed.value = feedResult.value.data
    if (picksResult.ok) {
      _picks.value = picksResult.value
    }
  }

  function setSort(next: LibrarySort): void {
    _sort.value = next
    void loadFeed()
  }

  function setScope(next: LibraryScope): void {
    _scope.value = next
    void loadFeed()
  }

  async function loadDetail(id: string): Promise<void> {
    _loading.value = true
    _error.value = undefined
    _comments.value = []
    _commentsCursor.value = null
    const result = await communityClient.detail(_token(), id)
    _loading.value = false
    if (!result.ok) {
      _error.value = result.error.message
      _detail.value = undefined
      return
    }
    _detail.value = result.value
    await loadComments(id)
  }

  async function loadComments(id: string): Promise<void> {
    const cursor = _commentsCursor.value ?? undefined
    const result = await communityClient.comments(_token(), id, cursor)
    if (!result.ok) {
      return
    }
    _comments.value =
      cursor === undefined ? result.value.data : [..._comments.value, ...result.value.data]
    _commentsCursor.value = result.value.nextCursor
  }

  async function toggleBoost(id: string): Promise<void> {
    const token = _requireToken()
    if (token === undefined) {
      return
    }
    const result = await communityClient.toggleBoost(token, id)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    trackAnalyticsEvent(ANALYTICS_EVENT.scriptBoosted)
    const { boosts, boosted } = result.value
    _feed.value = _feed.value.map((entry) =>
      entry.id === id ? { ...entry, boosts, boostedByMe: boosted } : entry,
    )
    _picks.value = _picks.value.map((entry) =>
      entry.id === id ? { ...entry, boosts, boostedByMe: boosted } : entry,
    )
    if (_detail.value?.id === id) {
      _detail.value = { ..._detail.value, boosts, boostedByMe: boosted }
    }
    if (_authorPage.value !== undefined) {
      _authorPage.value = {
        ..._authorPage.value,
        scripts: _authorPage.value.scripts.map((entry) =>
          entry.id === id ? { ...entry, boosts, boostedByMe: boosted } : entry,
        ),
      }
    }
  }

  async function addComment(id: string, body: string): Promise<boolean> {
    const token = _requireToken()
    if (token === undefined) {
      return false
    }
    const result = await communityClient.addComment(token, id, body)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    trackAnalyticsEvent(ANALYTICS_EVENT.scriptCommented)
    _comments.value = [result.value, ..._comments.value]
    if (_detail.value?.id === id) {
      _detail.value = { ..._detail.value, comments: _detail.value.comments + 1 }
    }
    return true
  }

  async function report(id: string, reason: string): Promise<boolean> {
    const token = _requireToken()
    if (token === undefined) {
      return false
    }
    const result = await communityClient.report(token, id, reason)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    return true
  }

  async function hide(id: string): Promise<boolean> {
    const token = _requireToken()
    if (token === undefined) {
      return false
    }
    const result = await communityClient.hide(token, id)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _feed.value = _feed.value.filter((entry) => entry.id !== id)
    _picks.value = _picks.value.filter((entry) => entry.id !== id)
    return true
  }

  async function publish(body: {
    scriptId: string
    title: string
    description: string
    symbols: string[]
    licenceNote: string
    originalAuthor?: string
  }): Promise<PublicationView | undefined> {
    const token = _requireToken()
    if (token === undefined) {
      return undefined
    }
    const result = await communityClient.publish(token, body)
    if (!result.ok) {
      _error.value = result.error.message
      return undefined
    }
    trackAnalyticsEvent(ANALYTICS_EVENT.scriptPublished)
    return result.value
  }

  async function updatePublication(
    id: string,
    body: { source: string; releaseNote: string },
  ): Promise<boolean> {
    const token = _requireToken()
    if (token === undefined) {
      return false
    }
    const result = await communityClient.update(token, id, body)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    trackAnalyticsEvent(ANALYTICS_EVENT.scriptUpdated)
    _detail.value = result.value
    return true
  }

  async function editPublication(
    id: string,
    body: { title: string; description: string; symbols: string[] },
  ): Promise<boolean> {
    const token = _requireToken()
    if (token === undefined) {
      return false
    }
    const result = await communityClient.edit(token, id, body)
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _detail.value = result.value
    return true
  }

  /** The signed-in author's own publication of a saved script, or
   * undefined when the script is not published. A miss here is a
   * normal state (most scripts are unpublished), never an error the
   * views should render, so it bypasses the store's error slot. */
  async function publicationForScript(scriptId: string): Promise<PublicationView | undefined> {
    const token = _token()
    if (token === undefined) {
      return undefined
    }
    const result = await communityClient.byScript(token, scriptId)
    return result.ok ? result.value : undefined
  }

  async function loadAuthor(id: string): Promise<void> {
    _loading.value = true
    _error.value = undefined
    const result = await communityClient.author(_token(), id)
    _loading.value = false
    if (!result.ok) {
      _error.value = result.error.message
      _authorPage.value = undefined
      return
    }
    _authorPage.value = result.value
  }

  async function search(query: string): Promise<void> {
    const result = await communityClient.search(_token(), query)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _searchResults.value = {
      publications: result.value.publications,
      authors: result.value.authors,
    }
  }

  function clearSearch(): void {
    _searchResults.value = undefined
  }

  async function loadFollows(): Promise<void> {
    const token = _token()
    if (token === undefined) {
      _follows.value = []
      return
    }
    const result = await communityClient.follows(token)
    if (result.ok) {
      _follows.value = result.value.data
    }
  }

  function isFollowing(symbolId: string): boolean {
    return _follows.value.some((follow) => follow.symbolId === symbolId)
  }

  async function toggleFollow(symbolId: string): Promise<void> {
    const token = _requireToken()
    if (token === undefined) {
      return
    }
    const existing = _follows.value.find((follow) => follow.symbolId === symbolId)
    if (existing !== undefined) {
      const result = await communityClient.unfollow(token, existing.id)
      if (result.ok) {
        _follows.value = _follows.value.filter((follow) => follow.id !== existing.id)
      }
      return
    }
    const result = await communityClient.follow(token, symbolId)
    if (result.ok) {
      _follows.value = [result.value, ..._follows.value]
    }
  }

  return {
    feed,
    picks,
    detail,
    comments,
    commentsCursor,
    authorPage,
    searchResults,
    follows,
    sort,
    scope,
    loading,
    error,
    loadFeed,
    setSort,
    setScope,
    loadDetail,
    loadComments,
    toggleBoost,
    addComment,
    report,
    hide,
    publish,
    updatePublication,
    editPublication,
    publicationForScript,
    loadAuthor,
    search,
    clearSearch,
    loadFollows,
    isFollowing,
    toggleFollow,
  }
})
