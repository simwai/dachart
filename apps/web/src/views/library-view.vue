<script setup lang="ts">
// The library front page: the Editors' Picks shelf over the feed,
// with the three sorts (newest, most boosted, trending), the
// Following scope for signed-in readers, and search across public
// scripts and authors.
import {
  PhBell,
  PhChartLine,
  PhClock,
  PhGlobe,
  PhMagnifyingGlass,
  PhRocketLaunch,
  PhTrendUp,
  PhUploadSimple,
} from '@phosphor-icons/vue'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { libraryHref } from '../api/community-client'
import AppButton from '../components/app-button.vue'
import LibraryShell from '../components/library-shell.vue'
import PublicationCard from '../components/publication-card.vue'
import PublishDialog from '../components/publish-dialog.vue'
import { useAuthStore } from '../stores/auth-store'
import { useCommunityStore } from '../stores/community-store'
import { type LibraryScope } from '../stores/library-scope.type'
import { type LibrarySort } from '../stores/library-sort.type'
import { usePineStore } from '../stores/pine-store'
import { searchShippedCatalogue } from '../pine/script-catalogue'
import { type ScriptCatalogueEntry } from '../pine/script-catalogue-entry.interface.js'
import { setPageMeta } from '../utils/page-meta'

const { t } = useI18n()
const community = useCommunityStore()
const auth = useAuthStore()
const pine = usePineStore()

const _query = ref('')
const _publishOpen = ref(false)
const _shippedResults = ref<readonly ScriptCatalogueEntry[]>([])

onMounted(async () => {
  setPageMeta(
    'Script Library — DaChart',
    'Public open-source Pine scripts on DaChart: community publications, curated ports and the free pack, searchable by script and by author.',
  )
  trackAnalyticsEvent(ANALYTICS_EVENT.libraryOpened)
  await community.loadFeed()
  if (auth.isAuthenticated) {
    await pine.load(auth.accessToken ?? undefined)
    await community.loadFollows()
  }
})

async function onSearch(): Promise<void> {
  const query = _query.value.trim()
  if (query === '') {
    community.clearSearch()
    _shippedResults.value = []
    return
  }
  _shippedResults.value = searchShippedCatalogue(query)
  await community.search(query)
}

function onOpenShipped(entry: ScriptCatalogueEntry): void {
  try {
    window.localStorage.setItem(
      'dachart.pendingScript',
      JSON.stringify({ mode: 'apply', name: entry.name, source: entry.source }),
    )
  } catch {
    // Storage unavailable: the chart hand-off is a convenience only.
  }
  const prefix = window.location.pathname.startsWith('/app/') ? '/app' : ''
  window.location.href = `${prefix}/`
}

async function onPublish(body: {
  scriptId: string
  title: string
  description: string
  symbols: string[]
  licenceNote: string
  originalAuthor?: string
}): Promise<void> {
  const created = await community.publish(body)
  if (created !== undefined) {
    _publishOpen.value = false
    window.location.href = libraryHref(`/script/${created.id}`)
  }
}
</script>

<template>
  <LibraryShell>
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="flex-1 text-title font-semibold">{{ t('community.title') }}</h1>
      <AppButton
        v-if="auth.isAuthenticated"
        :icon="PhUploadSimple"
        :label="t('community.publish')"
        variant="primary"
        testid="library-publish"
        @click="_publishOpen = true"
      />
    </div>

    <form class="flex items-center gap-2" @submit.prevent="onSearch">
      <input
        v-model="_query"
        class="min-h-9 flex-1 rounded-md border border-border bg-surface px-2 py-1.5 text-body text-fg"
        :placeholder="t('community.searchPlaceholder')"
        :aria-label="t('community.searchPlaceholder')"
        data-testid="library-search"
      />
      <AppButton
        :icon="PhMagnifyingGlass"
        :tooltip="t('community.searchPlaceholder')"
        type="submit"
        testid="library-search-submit"
      />
    </form>

    <template v-if="community.searchResults">
      <section class="flex flex-col gap-2" data-testid="library-search-results">
        <div v-if="community.searchResults.authors.length > 0" class="flex flex-col gap-1">
          <h2 class="text-body font-medium text-muted">{{ t('community.searchAuthors') }}</h2>
          <a
            v-for="author in community.searchResults.authors"
            :key="author.id"
            class="text-body text-fg hover:text-accent"
            :href="libraryHref(`/author/${author.id}`)"
          >
            {{ author.name }} · {{ author.scriptCount }} {{ t('community.profileScripts') }} ·
            {{ author.totalBoosts }} {{ t('community.boosts') }}
          </a>
        </div>
        <PublicationCard
          v-for="publication in community.searchResults.publications"
          :key="publication.id"
          :publication="publication"
          @boost="(id) => community.toggleBoost(id)"
        />
        <div v-if="_shippedResults.length > 0" class="flex flex-col gap-1">
          <h2 class="text-body font-medium text-muted">{{ t('community.searchShipped') }}</h2>
          <div
            v-for="entry in _shippedResults"
            :key="entry.key"
            class="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface p-2.5"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-body font-medium">{{ entry.title }}</span>
              <span v-if="entry.author" class="block truncate text-caption text-muted">
                {{ entry.author }}
              </span>
            </span>
            <AppButton
              :icon="PhChartLine"
              :label="t('community.openInChart')"
              :testid="`shipped-open-${entry.key}`"
              @click="onOpenShipped(entry)"
            />
          </div>
        </div>
        <p
          v-if="
            community.searchResults.publications.length === 0 &&
            community.searchResults.authors.length === 0 &&
            _shippedResults.length === 0
          "
          class="text-body text-muted"
        >
          {{ t('community.noResults') }}
        </p>
      </section>
    </template>

    <template v-else>
      <section v-if="community.picks.length > 0" class="flex flex-col gap-2">
        <h2 class="text-body font-medium text-muted">{{ t('community.picksTitle') }}</h2>
        <PublicationCard
          v-for="publication in community.picks"
          :key="publication.id"
          :publication="publication"
          @boost="(id) => community.toggleBoost(id)"
        />
      </section>

      <div class="flex flex-wrap items-center gap-1.5" role="group">
        <AppButton
          :icon="PhClock"
          :label="t('community.sortNew')"
          :active="community.sort === 'new'"
          testid="sort-new"
          @click="community.setSort('new' as LibrarySort)"
        />
        <AppButton
          :icon="PhRocketLaunch"
          :label="t('community.sortTop')"
          :active="community.sort === 'top'"
          testid="sort-top"
          @click="community.setSort('top' as LibrarySort)"
        />
        <AppButton
          :icon="PhTrendUp"
          :label="t('community.sortTrending')"
          :active="community.sort === 'trending'"
          testid="sort-trending"
          @click="community.setSort('trending' as LibrarySort)"
        />
        <span class="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <AppButton
          :icon="PhGlobe"
          :label="t('community.scopeAll')"
          :active="community.scope === 'all'"
          testid="scope-all"
          @click="community.setScope('all' as LibraryScope)"
        />
        <AppButton
          v-if="auth.isAuthenticated"
          :icon="PhBell"
          :label="t('community.scopeFollowing')"
          :active="community.scope === 'following'"
          testid="scope-following"
          @click="community.setScope('following' as LibraryScope)"
        />
      </div>

      <p v-if="community.error" class="text-body text-danger" role="alert">
        {{
          community.error === 'sign-in-required'
            ? t('community.signInRequired')
            : t('community.loadFailed')
        }}
      </p>
      <section class="flex flex-col gap-2" data-testid="library-feed">
        <PublicationCard
          v-for="publication in community.feed"
          :key="publication.id"
          :publication="publication"
          @boost="(id) => community.toggleBoost(id)"
        />
        <p v-if="!community.loading && community.feed.length === 0" class="text-body text-muted">
          {{
            community.scope === 'following'
              ? t('community.emptyFollowing')
              : t('community.emptyFeed')
          }}
        </p>
      </section>
    </template>

    <PublishDialog v-if="_publishOpen" @close="_publishOpen = false" @publish="onPublish" />
  </LibraryShell>
</template>
