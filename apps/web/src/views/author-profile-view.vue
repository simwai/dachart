<script setup lang="ts">
// The minimal author profile: name, member since, how many public
// scripts, how many boosts they collected in total, and the scripts
// themselves. No following, no activity feed — v1 keeps the profile
// a byline with evidence, not a social surface.
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import LibraryShell from '../components/library-shell.vue'
import PublicationCard from '../components/publication-card.vue'
import { formatDate } from '../i18n'
import { useCommunityStore } from '../stores/community-store'
import { setPageMeta } from '../utils/page-meta'

interface Props {
  authorId: string
}

const props = defineProps<Props>()

const { t } = useI18n()
const community = useCommunityStore()

onMounted(async () => {
  await community.loadAuthor(props.authorId)
  const page = community.authorPage
  if (page !== undefined) {
    setPageMeta(
      `${page.profile.name} — DaChart script author`,
      `${page.profile.name} published ${page.profile.scriptCount} public scripts on DaChart (${page.profile.totalBoosts} boosts).`,
    )
  }
})

function dateLabel(epochSeconds: string): string {
  return formatDate(new Date(Number(epochSeconds) * 1000))
}
</script>

<template>
  <LibraryShell>
    <p v-if="community.error && !community.authorPage" class="text-body text-danger" role="alert">
      {{ t('community.loadFailed') }}
    </p>
    <template v-if="community.authorPage">
      <div class="flex flex-col gap-1" data-testid="author-profile">
        <h1 class="text-title font-semibold">{{ community.authorPage.profile.name }}</h1>
        <p class="text-body text-muted">
          {{
            t('community.profileMemberSince', {
              date: dateLabel(community.authorPage.profile.memberSince),
            })
          }}
        </p>
        <p class="text-body text-muted">
          {{ community.authorPage.profile.scriptCount }} {{ t('community.profileScripts') }}
          ·
          {{ community.authorPage.profile.totalBoosts }} {{ t('community.profileBoostsTotal') }}
        </p>
      </div>
      <section class="flex flex-col gap-2">
        <PublicationCard
          v-for="publication in community.authorPage.scripts"
          :key="publication.id"
          :publication="publication"
          @boost="(id) => community.toggleBoost(id)"
        />
      </section>
    </template>
  </LibraryShell>
</template>
