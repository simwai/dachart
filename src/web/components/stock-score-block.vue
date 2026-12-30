<script setup lang="ts">
// The score block under the fundamentals fields, in the same card:
// five fundamental dimensions of printed checks, the analyst
// consensus as a labelled display line (never scored), and the
// simplified model value with its assumptions printed from the same
// config object the engine calculates with. It renders nothing for
// symbols without financial data -- a score-shaped hole is better
// than a fabricated score.
import { computed, ref, watch } from "vue"
import { useI18n } from "vue-i18n"
import { PhCaretDown } from "@phosphor-icons/vue"

import type { StockScoreDimensionResult } from "../../shared/api-types.js"
import type { CandleSource } from "../../shared/candle.js"
import { MODEL_VALUE_ASSUMPTIONS } from "../../shared/stock-score.js"
import { fundamentalsApplies } from "../fundamentals"
import { dimensionFill, formatCheckNumbers, formatScoreValue } from "../stock-score"
import { formatIsoMinute } from "../time-format"
import { useAuthStore } from "../stores/auth-store"
import { useStockScoreStore } from "../stores/stock-score-store"

interface Props {
  symbolId: string | undefined
  source: CandleSource | undefined
}

const props = defineProps<Props>()

const { t } = useI18n()

const auth = useAuthStore()
const stockScore = useStockScoreStore()

const _applies = computed(() => fundamentalsApplies(props.source) && props.symbolId !== undefined)
const _data = computed(() => (_applies.value ? stockScore.forSymbol(props.symbolId) : undefined))
const _failed = computed(() => _applies.value && stockScore.failedFor(props.symbolId))
const _score = computed(() => _data.value?.score ?? null)
const _analyst = computed(() => _data.value?.analyst ?? null)
const _modelValue = computed(() => _data.value?.modelValue ?? null)
const _visible = computed(
  () =>
    _data.value !== undefined &&
    (_score.value !== null || _analyst.value !== null || _modelValue.value !== null),
)
const _fetchedLabel = computed(() =>
  _data.value === undefined
    ? undefined
    : t("stockScore.sourceNote", {
        time: `${formatIsoMinute(Date.parse(_data.value.fetchedAt))} UTC`,
      }),
)

const _expanded = ref<ReadonlySet<string>>(new Set())

function _toggleDimension(key: string): void {
  const next = new Set(_expanded.value)
  if (next.has(key)) {
    next.delete(key)
  } else {
    next.add(key)
  }
  _expanded.value = next
}

function _dimensionNote(dimension: StockScoreDimensionResult): string | undefined {
  if (dimension.note === "financialSector") {
    return t("stockScore.financialSectorNote")
  }
  if (dimension.note === "roeDistorted") {
    return t("stockScore.roeDistortedNote")
  }
  return undefined
}

const _modelRelation = computed(() => {
  const model = _modelValue.value
  if (model === null || model.difference === null || model.difference === 0) {
    return undefined
  }
  return model.difference < 0
    ? t("stockScore.modelAbove", { pct: formatScoreValue(-model.difference, "percent") })
    : t("stockScore.modelBelow", { pct: formatScoreValue(model.difference, "percent") })
})

const _modelAssumptions = computed(() => {
  const model = _modelValue.value
  if (model === null || model.fcfPerShare === null || model.growthRate === null) {
    return undefined
  }
  return t("stockScore.modelAssumptions", {
    fcf: formatScoreValue(model.fcfPerShare, "perShare"),
    growth: formatScoreValue(model.growthRate, "percentSigned"),
    years: MODEL_VALUE_ASSUMPTIONS.years,
    discount: formatScoreValue(MODEL_VALUE_ASSUMPTIONS.discountRate, "percent"),
    terminal: formatScoreValue(MODEL_VALUE_ASSUMPTIONS.terminalGrowth, "percent"),
  })
})

watch(
  () => props.symbolId,
  (symbolId) => {
    _expanded.value = new Set()
    if (fundamentalsApplies(props.source) && symbolId !== undefined) {
      void stockScore.load(auth.accessToken, symbolId)
    }
  },
  { immediate: true },
)
</script>

<template>
  <p v-if="_failed" class="py-1 text-label text-muted">{{ t("stockScore.unavailable") }}</p>
  <div v-else-if="_visible" class="flex flex-col gap-1 border-t border-border pt-2">
    <header class="flex items-baseline gap-1.5">
      <h4 class="text-body font-semibold tracking-label">{{ t("stockScore.title") }}</h4>
      <span v-if="_score" class="numeric ml-auto shrink-0 text-label text-fg">
        {{
          t("stockScore.aggregate", {
            passed: _score.passed,
            run: _score.run,
            index: _score.index,
          })
        }}
      </span>
    </header>

    <div v-if="_score" class="flex flex-col">
      <template v-for="dimension in _score.dimensions" :key="dimension.key">
        <div class="border-b border-border py-1 last:border-b-0">
          <button
            v-if="dimension.state === 'scored'"
            type="button"
            class="flex w-full items-baseline gap-2 text-left"
            :aria-expanded="_expanded.has(dimension.key)"
            @click="_toggleDimension(dimension.key)"
          >
            <span class="shrink-0 text-label text-muted">
              {{ t(`stockScore.dimensions.${dimension.key}`) }}
            </span>
            <span class="relative h-1 min-w-8 flex-1 rounded bg-surface-muted" aria-hidden="true">
              <span
                class="absolute inset-y-0 left-0 rounded bg-accent"
                :style="{ width: `${(dimensionFill(dimension) ?? 0) * 100}%` }"
              />
            </span>
            <span class="numeric shrink-0 text-label text-fg">
              {{ dimension.passed }}/{{ dimension.run }}
            </span>
            <PhCaretDown
              :size="12"
              aria-hidden="true"
              class="shrink-0 self-center text-muted transition-transform"
              :class="{ 'rotate-180': _expanded.has(dimension.key) }"
            />
          </button>
          <div v-else class="flex items-baseline justify-between gap-2">
            <span class="shrink-0 text-label text-muted">
              {{ t(`stockScore.dimensions.${dimension.key}`) }}
            </span>
            <span class="text-label text-muted">
              {{ dimension.state === "noDividend" ? "" : t("stockScore.noData") }}
            </span>
          </div>
          <p v-if="dimension.state === 'noDividend'" class="pt-0.5 text-caption text-muted">
            {{ t("stockScore.noDividend") }}
          </p>
          <template v-if="dimension.state === 'scored' && _expanded.has(dimension.key)">
            <ul class="flex flex-col pt-0.5">
              <li
                v-for="checkResult in dimension.checks"
                :key="checkResult.key"
                class="flex items-baseline justify-between gap-2 py-0.5"
              >
                <span class="min-w-0 text-label text-fg">
                  {{
                    t(`stockScore.checks.${checkResult.key}`, {
                      value: formatCheckNumbers(checkResult).value,
                      reference: formatCheckNumbers(checkResult).reference ?? "",
                    })
                  }}
                </span>
                <span
                  class="shrink-0 text-label"
                  :class="checkResult.passed ? 'text-accent' : 'text-muted'"
                  aria-hidden="true"
                >
                  {{ checkResult.passed ? "✓" : "✗" }}
                </span>
              </li>
            </ul>
            <p v-if="_dimensionNote(dimension)" class="pt-0.5 text-caption text-muted">
              {{ _dimensionNote(dimension) }}
            </p>
            <p v-if="dimension.key === 'valuation'" class="pt-0.5 text-caption text-muted">
              {{ t("stockScore.valuationNote") }}
            </p>
          </template>
        </div>
      </template>
    </div>

    <div v-if="_analyst" class="flex flex-col gap-0.5 pt-1">
      <h5 class="text-label font-semibold tracking-label">{{ t("stockScore.analystTitle") }}</h5>
      <p v-if="_analyst.gated" class="text-label text-muted">
        {{ t("stockScore.analystGated", { count: _analyst.opinions ?? "–" }) }}
      </p>
      <template v-else>
        <p class="text-label text-fg">
          <template v-if="_analyst.label">
            {{ t(`stockScore.analystLabels.${_analyst.label}`) }} ·
          </template>
          {{ t("stockScore.analystOpinions", { count: _analyst.opinions ?? "–" }) }}
        </p>
        <p
          v-if="_analyst.strongBuy !== null"
          class="numeric text-caption text-muted"
        >
          {{
            t("stockScore.analystCounts", {
              strongBuy: _analyst.strongBuy ?? "–",
              buy: _analyst.buy ?? "–",
              hold: _analyst.hold ?? "–",
              sell: _analyst.sell ?? "–",
              strongSell: _analyst.strongSell ?? "–",
            })
          }}
        </p>
        <p
          v-if="_analyst.targetMeanPrice !== null && _analyst.targetUpside !== null"
          class="numeric text-label text-fg"
        >
          {{
            t("stockScore.analystTarget", {
              target: formatScoreValue(_analyst.targetMeanPrice, "perShare"),
              upside: formatScoreValue(_analyst.targetUpside, "percentSigned"),
            })
          }}
        </p>
        <p class="text-caption text-muted">{{ t("stockScore.analystCaveat") }}</p>
      </template>
    </div>

    <div v-if="_modelValue" class="flex flex-col gap-0.5 pt-1">
      <h5 class="text-label font-semibold tracking-label">{{ t("stockScore.modelTitle") }}</h5>
      <p v-if="_modelValue.negativeFcf" class="text-label text-muted">
        {{ t("stockScore.modelNegativeFcf") }}
      </p>
      <template v-else-if="_modelValue.valuePerShare !== null">
        <p class="numeric text-label text-fg">
          {{
            t("stockScore.modelLine", {
              value: formatScoreValue(_modelValue.valuePerShare, "perShare"),
              currency: _data?.currency ?? "",
            })
          }}
        </p>
        <p v-if="_modelRelation" class="numeric text-label text-muted">{{ _modelRelation }}</p>
        <p v-if="_modelAssumptions" class="text-caption text-muted">{{ _modelAssumptions }}</p>
      </template>
    </div>

    <p class="pt-1 text-caption text-muted">{{ t("stockScore.disclaimer") }}</p>
    <p v-if="_fetchedLabel" class="text-caption text-muted">{{ _fetchedLabel }}</p>
  </div>
</template>
