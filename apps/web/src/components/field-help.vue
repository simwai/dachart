<script setup lang="ts">
import { PhQuestion } from '@phosphor-icons/vue'
import { onUnmounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'

interface Props {
  /** Plain-language explanation the bubble shows. */
  text: string
  /** Coarse field key for the usage event; never user content. */
  field: string
  /** The visible label this help belongs to, for the accessible name. */
  label: string
}

const props = defineProps<Props>()

const { t } = useI18n()

const _open = ref(false)
const _button = ref<HTMLButtonElement | undefined>(undefined)
const _style = ref<Record<string, string>>({})
const _bubbleId = useId()

// The bubble is teleported to the body and positioned from the
// button's rect because the bottom panel clips overflow on both
// axes: an absolutely positioned bubble inside the panel would be
// cut off at the panel edges exactly on the narrow phone screens
// the help exists for.
const BUBBLE_WIDTH_PX = 260
const EDGE_PX = 8
const GAP_PX = 6
// Rough bubble height, used only to decide whether the bubble opens
// above the button when there is not enough room below it.
const BUBBLE_HEIGHT_PX = 150

function _place(): void {
  const button = _button.value
  if (button === undefined) {
    return
  }
  const rect = button.getBoundingClientRect()
  const width = Math.min(BUBBLE_WIDTH_PX, window.innerWidth - EDGE_PX * 2)
  const left = Math.max(EDGE_PX, Math.min(rect.left, window.innerWidth - width - EDGE_PX))
  const style: Record<string, string> = { left: `${left}px`, width: `${width}px` }
  if (rect.bottom + GAP_PX + BUBBLE_HEIGHT_PX <= window.innerHeight) {
    style['top'] = `${rect.bottom + GAP_PX}px`
  } else {
    style['bottom'] = `${window.innerHeight - rect.top + GAP_PX}px`
  }
  _style.value = style
}

function _onDocumentPointerDown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (target === null || _button.value === undefined) {
    return
  }
  if (_button.value.contains(target)) {
    return
  }
  const bubble = document.getElementById(_bubbleId)
  if (bubble !== null && bubble.contains(target)) {
    return
  }
  _hide()
}

function _onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    _hide()
  }
}

function _onDocumentScroll(): void {
  // The bubble is anchored to a rect snapshot; once anything scrolls
  // that anchor is stale, so the bubble closes instead of drifting.
  _hide()
}

function _show(): void {
  if (_open.value) {
    return
  }
  _place()
  _open.value = true
  document.addEventListener('pointerdown', _onDocumentPointerDown)
  document.addEventListener('keydown', _onDocumentKeyDown)
  document.addEventListener('scroll', _onDocumentScroll, true)
  // The event fires on the open transition only, so a hover that
  // sweeps across several labels does not count one open per pixel.
  trackAnalyticsEvent(ANALYTICS_EVENT.optimiserFieldHelpOpened, { field: props.field })
}

function _hide(): void {
  if (!_open.value) {
    return
  }
  _open.value = false
  document.removeEventListener('pointerdown', _onDocumentPointerDown)
  document.removeEventListener('keydown', _onDocumentKeyDown)
  document.removeEventListener('scroll', _onDocumentScroll, true)
}

function _toggle(): void {
  if (_open.value) {
    _hide()
  } else {
    _show()
  }
}

// Hover opens only for non-touch pointers: a tap fires pointerenter
// and pointerleave around the click (emulated browsers move the
// virtual mouse away right after a tap), so touch hover events would
// close the bubble the same tap just opened. Touch and keyboard go
// through the click toggle instead; focus alone never opens, because
// the following Enter/Space click would instantly close it again.
function _onPointerEnter(event: PointerEvent): void {
  if (event.pointerType !== 'touch') {
    _show()
  }
}

function _onPointerLeave(event: PointerEvent): void {
  if (event.pointerType !== 'touch') {
    _hide()
  }
}

onUnmounted(() => {
  _hide()
})
</script>

<template>
  <!-- The button stops and prevents the click because it sits inside
       the field's <label>: without that, tapping the help marker would
       also activate the labelled control (open the select, focus the
       input) behind the bubble. -->
  <button
    ref="_button"
    type="button"
    class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border text-muted outline-none hover:text-fg focus:border-accent focus:text-fg"
    :aria-label="t('tester.wfo.helpButtonLabel', { label: props.label })"
    :aria-expanded="_open"
    :aria-describedby="_open ? _bubbleId : undefined"
    :data-testid="`field-help-${props.field}`"
    @click.stop.prevent="_toggle"
    @pointerenter="_onPointerEnter"
    @pointerleave="_onPointerLeave"
    @blur="_hide"
  >
    <PhQuestion :size="12" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <div
      v-if="_open"
      :id="_bubbleId"
      role="tooltip"
      class="fixed z-50 rounded-md border border-border bg-surface p-2 text-[12px] leading-snug text-fg shadow-lg"
      :style="_style"
      :data-testid="`field-help-bubble-${props.field}`"
    >
      {{ props.text }}
    </div>
  </Teleport>
</template>
