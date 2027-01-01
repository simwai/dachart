<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'
import { formatNumber } from '../i18n'
import { rankTrials } from '../pine/parameter-map.js'
import { useSettingsStore } from '../stores/settings-store'

interface Props {
  trials: readonly WfoPersistedTrial[]
  scoreKind: 'stern' | 'calmar'
  running: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  select: [trial: WfoPersistedTrial]
  applyTrial: [trial: WfoPersistedTrial]
  saveSet: [trial: WfoPersistedTrial]
}>()
const { t } = useI18n()
const settings = useSettingsStore()
const _expanded = ref(false)
const _selected = ref<WfoPersistedTrial | undefined>(undefined)

const _ranked = computed(() => rankTrials(props.trials))
const _visible = computed(() => (_expanded.value ? _ranked.value : _ranked.value.slice(0, 5)))

function format(value: number, digits = 2): string {
  return formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

function formatNullable(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined
    ? t('tester.wfo.notAvailable')
    : format(value, digits)
}

function paramsLabel(trial: WfoPersistedTrial): string {
  return Object.entries(trial.varied)
    .map(([id, value]) => `${id} = ${String(value)}`)
    .join(' · ')
}

function select(trial: WfoPersistedTrial): void {
  _selected.value = trial
  emit('select', trial)
}
</script>

<template>
  <section class="flex flex-col gap-1" data-testid="top-sets-list">
    <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.optimiser.topSetsTitle') }}</h4>
    <div class="overflow-x-auto">
      <table
        class="min-w-full text-[11px]"
        :data-density="settings.tableDensity"
        data-testid="top-sets-table"
      >
        <thead>
          <tr class="text-left text-muted">
            <th class="px-1 py-0.5">#</th>
            <th class="px-1 py-0.5">{{ t('tester.wfo.optimiser.colParams') }}</th>
            <th class="px-1 py-0.5">
              {{ t('tester.wfo.optimiser.colScore') }} ({{
                scoreKind === 'stern' ? 'STERN' : 'Calmar'
              }})
            </th>
            <th class="px-1 py-0.5">{{ t('tester.wfo.optimiser.colTrades') }}</th>
            <th class="px-1 py-0.5">{{ t('tester.wfo.optimiser.colProfitFactor') }}</th>
            <th class="px-1 py-0.5"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(trial, index) in _visible"
            :key="trial.tuple.join(',')"
            class="cursor-pointer border-t border-border align-top"
            :class="_selected === trial ? 'bg-surface-muted' : ''"
            data-testid="top-sets-row"
            @click="select(trial)"
          >
            <td class="px-1 py-0.5">{{ index + 1 }}</td>
            <td class="px-1 py-0.5">{{ paramsLabel(trial) }}</td>
            <td class="px-1 py-0.5">{{ formatNullable(trial.score, 1) }}</td>
            <td class="px-1 py-0.5">{{ trial.metrics?.closedTrades ?? '—' }}</td>
            <td class="px-1 py-0.5">{{ formatNullable(trial.metrics?.profitFactor ?? null) }}</td>
            <td class="px-1 py-0.5">
              <div class="flex flex-wrap gap-1">
                <button
                  type="button"
                  class="min-h-7 rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent disabled:opacity-40"
                  :disabled="running"
                  data-testid="top-sets-apply"
                  @click.stop="emit('applyTrial', trial)"
                >
                  {{ t('tester.wfo.optimiser.applyTrial') }}
                </button>
                <button
                  type="button"
                  class="min-h-7 rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent disabled:opacity-40"
                  :disabled="running"
                  data-testid="top-sets-save"
                  @click.stop="emit('saveSet', trial)"
                >
                  {{ t('tester.wfo.paramSets.saveAsSet') }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <button
      v-if="_ranked.length > 5"
      type="button"
      class="self-start text-[12px] text-accent underline-offset-2 hover:underline"
      data-testid="top-sets-expand"
      @click="_expanded = !_expanded"
    >
      {{ _expanded ? t('tester.wfo.optimiser.hideSets') : t('tester.wfo.optimiser.allSets') }}
    </button>
  </section>
</template>
