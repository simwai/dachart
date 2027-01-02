<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import katex from 'katex'
import 'katex/dist/katex.min.css'

import {
  STERN_FORMULA_STEPS,
  STERN_LEGEND_ENTRIES,
  STERN_ZERO_RULE_KEYS,
} from '../utils/stern/stern-formula'

const { t } = useI18n()

// Rendered once per dialog open: the formula is a constant, so the
// KaTeX HTML never changes while the dialog is up. throwOnError stays
// off so a bad string would degrade to KaTeX's red source text instead
// of taking the dialog down; tests/stern-formula.test.ts renders every
// step and fails on that marker, so a typo cannot ship silently.
function renderStep(tex: string): string {
  return katex.renderToString(tex, { displayMode: true, throwOnError: false })
}

function renderSymbol(tex: string): string {
  return katex.renderToString(tex, { displayMode: false, throwOnError: false })
}

const _stepHtml = computed<readonly string[]>(() => STERN_FORMULA_STEPS.map(renderStep))

const _legend = computed(() =>
  STERN_LEGEND_ENTRIES.map((entry) => ({ id: entry.id, symbolHtml: renderSymbol(entry.tex) })),
)
</script>

<template>
  <!-- eslint-disable vue/no-v-html -- content is KaTeX output over the constant strings in stern-formula.ts; no user input reaches it -->
  <div class="flex flex-col gap-3" data-testid="tester-stern-formula">
    <h5 class="text-body font-semibold">{{ t('tester.sternInfo.formulaTitle') }}</h5>
    <!-- A wide step scrolls sideways inside its own row instead of
         stretching the dialog past the phone's edge. -->
    <div
      v-for="(html, index) in _stepHtml"
      :key="index"
      class="stern-step overflow-x-auto text-title leading-normal"
      v-html="html"
    />
    <h5 class="text-body font-semibold">{{ t('tester.sternInfo.legendTitle') }}</h5>
    <dl class="flex flex-col gap-1.5">
      <div v-for="entry in _legend" :key="entry.id" class="flex items-baseline gap-2">
        <dt
          class="w-28 shrink-0 overflow-x-auto whitespace-nowrap text-body"
          v-html="entry.symbolHtml"
        />
        <dd class="min-w-0 flex-1 text-body leading-relaxed text-muted">
          {{ t(`tester.sternInfo.legend.${entry.id}`) }}
        </dd>
      </div>
    </dl>
    <h5 class="text-body font-semibold">{{ t('tester.sternInfo.zeroTitle') }}</h5>
    <p class="text-body leading-relaxed text-muted">{{ t('tester.sternInfo.zeroIntro') }}</p>
    <ul class="list-disc pl-5 text-body leading-relaxed text-muted">
      <li v-for="key in STERN_ZERO_RULE_KEYS" :key="key">
        {{ t(`tester.sternInfo.zero.${key}`) }}
      </li>
    </ul>
  </div>
  <!-- eslint-enable vue/no-v-html -->
</template>

<style scoped>
/* KaTeX centres display math (on the inner .katex, not the wrapper)
   and gives it a full em of vertical air; in a narrow dialog the
   centre alignment pushes wide formulas past the left edge where
   scrolling cannot reach them, and the default margins would double
   the dialog's height. */
.stern-step :deep(.katex-display) {
  margin: 0.2em 0;
}

.stern-step :deep(.katex-display > .katex) {
  text-align: left;
}
</style>
