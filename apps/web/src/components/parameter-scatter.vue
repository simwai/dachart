<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

import { type ScatterPoint } from '../pine/scatter-point.interface.js'

interface Props {
  points: readonly ScatterPoint[]
}

const props = defineProps<Props>()
const _canvas = ref<HTMLCanvasElement | undefined>(undefined)

// One canvas redraw per batched model update: at thousands of
// trials a DOM node per point would cost more than the search
// itself, and the scatter is an orientation aid, not a data table.
function draw(): void {
  const canvas = _canvas.value
  if (canvas === undefined) {
    return
  }
  const ctx = canvas.getContext('2d')
  if (ctx === null) {
    return
  }
  const width = canvas.width
  const height = canvas.height
  ctx.clearRect(0, 0, width, height)
  if (props.points.length === 0) {
    return
  }
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const point of props.points) {
    minX = Math.min(minX, point.x)
    maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.score)
    maxY = Math.max(maxY, point.score)
  }
  const spanX = maxX - minX === 0 ? 1 : maxX - minX
  const spanY = maxY - minY === 0 ? 1 : maxY - minY
  const styles = getComputedStyle(document.documentElement)
  const muted = styles.getPropertyValue('--color-muted') || '#888'
  const accent = styles.getPropertyValue('--color-accent') || '#9a8ac6'
  for (const pass of [false, true]) {
    for (const point of props.points) {
      if (point.top !== pass) {
        continue
      }
      const x = 6 + ((point.x - minX) / spanX) * (width - 12)
      const y = height - 6 - ((point.score - minY) / spanY) * (height - 12)
      ctx.beginPath()
      ctx.arc(x, y, point.top ? 3 : 2, 0, Math.PI * 2)
      ctx.fillStyle = point.top ? accent : muted
      if (point.top) {
        ctx.shadowColor = accent
        ctx.shadowBlur = 6
      } else {
        ctx.shadowBlur = 0
      }
      ctx.fill()
    }
  }
  ctx.shadowBlur = 0
}

onMounted(draw)
// Genuine external-system sync: the canvas is an imperative surface
// the reactive template cannot paint, so new batched points redraw it.
watch(() => props.points, draw)
</script>

<template>
  <canvas ref="_canvas" width="320" height="180" class="w-full" data-testid="parameter-scatter" />
</template>
