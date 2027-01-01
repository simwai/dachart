<script setup lang="ts">
// The two ownership sections under the fundamentals block: insider
// transactions and the institutional holder rows. Both follow the
// active pane's symbol like the block above them and render nothing
// for non-stock symbols. A section whose source module came back
// empty says so in words -- a missing table would read as "nobody
// holds this", which the data does not claim.
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type InsiderTransaction } from '@dachart/shared/insider-transaction.interface.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'
import { fundamentalsApplies } from '../utils/stocks/fundamentals'
import {
  formatFullShareCount,
  formatMoneyAmount,
  formatNetShares,
  formatOwnershipDate,
  formatPositionChange,
  formatShareCount,
  formatStake,
} from '../utils/stocks/stock-ownership'
import { formatNumber } from '../i18n'
import { useAuthStore } from '../stores/auth-store'
import { useStockOwnershipStore } from '../stores/stock-ownership-store'

interface Props {
  symbolId: string | undefined
  source: CandleSource | undefined
}

const props = defineProps<Props>()

const { t } = useI18n()

const auth = useAuthStore()
const ownership = useStockOwnershipStore()

const _applies = computed(() => fundamentalsApplies(props.source) && props.symbolId !== undefined)
const _data = computed(() => (_applies.value ? ownership.forSymbol(props.symbolId) : undefined))
const _failed = computed(() => _applies.value && ownership.failedFor(props.symbolId))
const _insiders = computed(() => _data.value?.insiderTransactions ?? [])
const _holders = computed(() => _data.value?.institutionalHolders ?? [])
const _netLabel = computed(() =>
  _data.value?.insiderNet == null || _data.value === undefined
    ? undefined
    : t('fundamentals.insiderNet', {
        buys: _data.value.insiderNet.buyCount,
        sells: _data.value.insiderNet.sellCount,
        shares: formatNetShares(_data.value.insiderNet.netShares),
      }),
)
const _holdersNote = computed(() =>
  _data.value?.holdersReportDate == null || _data.value === undefined
    ? undefined
    : t('fundamentals.holdersNote', {
        date: formatOwnershipDate(_data.value.holdersReportDate),
      }),
)
const _holdersSummary = computed(() =>
  _data.value === undefined ||
  _data.value.institutionsPercentHeld === null ||
  _data.value.institutionsCount === null
    ? undefined
    : t('fundamentals.holdersSummary', {
        pct: formatStake(_data.value.institutionsPercentHeld) ?? '',
        count: formatNumber(_data.value.institutionsCount, { maximumFractionDigits: 0 }),
      }),
)

// For an unclassified row the source's own wording is the most
// honest label available; only a row without any wording falls back
// to the generic "other".
function _kindLabel(transaction: InsiderTransaction): string {
  if (transaction.kind === 'buy') {
    return t('fundamentals.insiderBuy')
  }
  if (transaction.kind === 'sell') {
    return t('fundamentals.insiderSell')
  }
  return transaction.transactionText ?? t('fundamentals.insiderOther')
}

function _kindClass(transaction: InsiderTransaction): string {
  if (transaction.kind === 'buy') {
    return 'text-long'
  }
  if (transaction.kind === 'sell') {
    return 'text-short'
  }
  return 'text-muted'
}

function _changeClass(value: number | null): string {
  if (value === null || value === 0) {
    return 'text-muted'
  }
  return value > 0 ? 'text-long' : 'text-short'
}

watch(
  () => props.symbolId,
  (symbolId) => {
    if (fundamentalsApplies(props.source) && symbolId !== undefined) {
      void ownership.load(auth.accessToken, symbolId)
    }
  },
  { immediate: true },
)
</script>

<template>
  <template v-if="_applies">
    <section class="flex flex-col gap-1 pt-1" data-testid="fundamentals-insiders">
      <h4 class="text-body font-semibold tracking-label">
        {{ t('fundamentals.insiderTitle') }}
      </h4>
      <p v-if="_failed" class="py-1 text-label text-muted">{{ t('fundamentals.unavailable') }}</p>
      <p v-else-if="_data === undefined" class="py-1 text-label text-muted">
        {{ t('fundamentals.loading') }}
      </p>
      <p v-else-if="_insiders.length === 0" class="py-1 text-label text-muted">
        {{ t('fundamentals.insiderNone') }}
      </p>
      <template v-else>
        <p v-if="_netLabel" class="text-label text-fg">{{ _netLabel }}</p>
        <ul class="flex flex-col">
          <li
            v-for="(transaction, index) in _insiders"
            :key="index"
            class="border-b border-border py-1 last:border-b-0"
          >
            <div class="flex items-baseline justify-between gap-2">
              <span class="min-w-0 truncate text-label text-fg">{{ transaction.filerName }}</span>
              <span class="shrink-0 text-caption text-muted">
                {{ formatOwnershipDate(transaction.date) }}
              </span>
            </div>
            <div v-if="transaction.filerRelation" class="truncate text-caption text-muted">
              {{ transaction.filerRelation }}
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <span class="min-w-0 truncate text-label" :class="_kindClass(transaction)">
                {{ _kindLabel(transaction) }}
                <span v-if="formatFullShareCount(transaction.shares)" class="numeric text-fg">
                  · {{ formatFullShareCount(transaction.shares) }}
                  {{ t('fundamentals.sharesUnit') }}
                </span>
              </span>
              <span
                v-if="formatMoneyAmount(transaction.value)"
                class="numeric shrink-0 text-label text-muted"
              >
                {{ formatMoneyAmount(transaction.value) }}
              </span>
            </div>
          </li>
        </ul>
      </template>
    </section>
    <section class="flex flex-col gap-1 pt-1" data-testid="fundamentals-holders">
      <h4 class="text-body font-semibold tracking-label">
        {{ t('fundamentals.holdersTitle') }}
      </h4>
      <p v-if="_failed" class="py-1 text-label text-muted">{{ t('fundamentals.unavailable') }}</p>
      <p v-else-if="_data === undefined" class="py-1 text-label text-muted">
        {{ t('fundamentals.loading') }}
      </p>
      <p v-else-if="_holders.length === 0" class="py-1 text-label text-muted">
        {{ t('fundamentals.holdersNone') }}
      </p>
      <template v-else>
        <p v-if="_holdersSummary" class="text-label text-fg">{{ _holdersSummary }}</p>
        <ul class="flex flex-col">
          <li
            v-for="holder in _holders"
            :key="holder.organization"
            class="border-b border-border py-1 last:border-b-0"
          >
            <div class="flex items-baseline justify-between gap-2">
              <span class="min-w-0 truncate text-label text-fg">{{ holder.organization }}</span>
              <span v-if="formatStake(holder.pctHeld)" class="numeric shrink-0 text-label text-fg">
                {{ formatStake(holder.pctHeld) }}
              </span>
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <span class="numeric min-w-0 truncate text-caption text-muted">
                <template v-if="formatShareCount(holder.shares)">
                  {{ formatShareCount(holder.shares) }} {{ t('fundamentals.sharesUnit') }} ·
                </template>
                {{ formatOwnershipDate(holder.reportDate) }}
              </span>
              <span
                v-if="formatPositionChange(holder.pctChange)"
                class="numeric shrink-0 text-label"
                :class="_changeClass(holder.pctChange)"
              >
                {{ formatPositionChange(holder.pctChange) }}
              </span>
            </div>
          </li>
        </ul>
        <p v-if="_holdersNote" class="pt-0.5 text-caption text-muted">{{ _holdersNote }}</p>
      </template>
    </section>
  </template>
</template>
