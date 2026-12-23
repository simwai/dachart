<script setup lang="ts">
// Every button carries a Phosphor icon: the `icon` prop is required, so
// a bare text-only button cannot be rendered through this component.
// Icon-only buttons must carry a tooltip (title + aria-label).

import type { Component } from "vue"
import { computed } from "vue"

interface Props {
  icon: Component
  label?: string | undefined
  tooltip?: string | undefined
  variant?: "default" | "primary" | "ghost" | "danger"
  active?: boolean
  disabled?: boolean
  testid?: string | undefined
  type?: "button" | "submit"
}

const props = withDefaults(defineProps<Props>(), {
  variant: "default",
  active: false,
  disabled: false,
  type: "button",
})

const emit = defineEmits<{ click: [] }>()

const _classes = computed(() => {
  // Composed from parts so no two classes ever set the same property:
  // the active state (accent border + text) wins over the variant's colours.
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[13px] leading-none transition-colors select-none disabled:opacity-50 disabled:cursor-wait"
  const background =
    props.variant === "primary"
      ? "bg-accent hover:brightness-110"
      : props.variant === "ghost"
        ? props.active
          ? "bg-surface-muted"
          : "bg-transparent hover:bg-surface-muted"
        : "bg-surface-muted"
  const border =
    props.active || props.variant === "primary"
      ? "border-accent"
      : props.variant === "ghost"
        ? "border-transparent"
        : props.variant === "danger"
          ? "border-border hover:border-danger"
          : "border-border hover:border-accent"
  const text = props.active
    ? "text-accent"
    : props.variant === "primary"
      ? "text-accent-ink font-semibold"
      : props.variant === "ghost"
        ? "text-muted hover:text-fg"
        : props.variant === "danger"
          ? "text-danger"
          : "text-fg hover:text-accent"
  return `${base} ${background} ${border} ${text}`
})
</script>

<template>
  <button
    :type="props.type"
    :disabled="props.disabled"
    :title="props.tooltip"
    :aria-label="props.label ?? props.tooltip"
    :data-testid="props.testid"
    :data-active="props.active || undefined"
    :class="_classes"
    @click="emit('click')"
  >
    <component :is="props.icon" :size="16" aria-hidden="true" />
    <span v-if="props.label">{{ props.label }}</span>
  </button>
</template>
