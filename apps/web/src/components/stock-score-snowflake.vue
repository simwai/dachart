<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { type StockScoreResult } from '@dachart/shared/stock-score-result.interface.js'
import {
  SNOWFLAKE_CENTER,
  snowflakeAxes,
  snowflakeGridPoints,
  snowflakePolygonPoints,
} from '../utils/stocks/stock-score'

interface Props {
  score: StockScoreResult
}

const props = defineProps<Props>()

const { t } = useI18n()

const _grid = computed(() =>
  [0.25, 0.5, 0.75, 1].map((fill) => ({ fill, points: snowflakeGridPoints(fill) })),
)

const _axes = computed(() => {
  const axesResult = snowflakeAxes(props.score.dimensions)
  const axes = axesResult.ok ? axesResult.value : []
  return axes.map((axis) => {
    const label = t(`stockScore.dimensions.${axis.dimension.key}`)
    return {
      ...axis,
      // The health label is the only two-word axis name in either
      // locale; breaking it keeps both words inside the panel.
      labelLines: axis.dimension.key === 'health' ? label.split(' ') : [label],
    }
  })
})

const _polygon = computed(() => snowflakePolygonPoints(props.score.dimensions))

const _ariaLabel = computed(() => {
  const readings = _axes.value.map((axis) => {
    const label = t(`stockScore.dimensions.${axis.dimension.key}`)
    if (axis.dimension.state === 'scored') {
      return `${label} ${axis.dimension.passed}/${axis.dimension.run}`
    }
    return axis.dimension.state === 'noDividend'
      ? `${label}: ${t('stockScore.snowflakeNoDividend')}`
      : `${label}: ${t('stockScore.noData')}`
  })
  return `${t('stockScore.snowflakeLabel')}: ${readings.join(', ')}`
})
</script>

<template>
  <figure class="flex flex-col items-center gap-1 py-1" data-testid="stock-score-snowflake">
    <svg
      class="h-auto w-full max-w-[280px]"
      viewBox="0 0 240 210"
      role="img"
      :aria-label="_ariaLabel"
    >
      <title>{{ _ariaLabel }}</title>
      <polygon
        v-for="ring in _grid"
        :key="ring.fill"
        :points="ring.points"
        class="snowflake-grid"
        :class="{ 'snowflake-grid-outer': ring.fill === 1 }"
      />
      <line
        v-for="axis in _axes"
        :key="`axis-${axis.dimension.key}`"
        :x1="SNOWFLAKE_CENTER.x"
        :y1="SNOWFLAKE_CENTER.y"
        :x2="axis.outerPoint.x"
        :y2="axis.outerPoint.y"
        class="snowflake-axis"
      />
      <polygon v-if="_polygon" :points="_polygon" class="snowflake-shape" />
      <template v-else>
        <template v-for="axis in _axes" :key="`spoke-${axis.dimension.key}`">
          <line
            v-if="axis.point"
            :x1="SNOWFLAKE_CENTER.x"
            :y1="SNOWFLAKE_CENTER.y"
            :x2="axis.point.x"
            :y2="axis.point.y"
            class="snowflake-spoke"
          />
        </template>
      </template>
      <template v-for="axis in _axes" :key="`point-${axis.dimension.key}`">
        <circle
          v-if="axis.point"
          :cx="axis.point.x"
          :cy="axis.point.y"
          r="3"
          class="snowflake-point"
        />
      </template>
      <text
        v-for="axis in _axes"
        :key="`label-${axis.dimension.key}`"
        :x="axis.labelPoint.x"
        :y="axis.labelPoint.y"
        text-anchor="middle"
        class="snowflake-label"
      >
        <tspan
          v-for="(line, lineIndex) in axis.labelLines"
          :key="line"
          :x="axis.labelPoint.x"
          :dy="lineIndex === 0 ? 0 : 12"
        >
          {{ line }}
        </tspan>
      </text>
    </svg>
    <figcaption class="numeric text-label font-semibold text-fg">
      {{
        t('stockScore.aggregate', {
          passed: props.score.passed,
          run: props.score.run,
          index: props.score.index,
        })
      }}
    </figcaption>
  </figure>
</template>

<style scoped>
.snowflake-grid {
  fill: none;
  stroke: var(--color-border);
  stroke-width: 1;
}

.snowflake-grid-outer {
  stroke: var(--color-muted);
}

.snowflake-axis {
  stroke: var(--color-border);
  stroke-width: 1;
}

.snowflake-shape {
  fill: var(--color-snowflake);
  fill-opacity: 0.3;
  stroke: var(--color-snowflake);
  stroke-linejoin: round;
  stroke-width: 2;
}

.snowflake-spoke {
  stroke: var(--color-snowflake);
  stroke-width: 2;
}

.snowflake-point {
  fill: var(--color-surface);
  stroke: var(--color-snowflake);
  stroke-width: 2;
}

.snowflake-label {
  fill: var(--color-muted);
  font-family: var(--font-body);
  font-size: var(--text-caption);
}
</style>
