<script setup lang="ts">
// A transparent textarea over a highlighted layer: both layers share one
// font, line height and padding, and the tokenizer is lossless, so the
// two stay glyph-aligned. The textarea owns editing, the layer colour.

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineErrorView } from '@dachart/shared/pine-error-view.interface.js'
import { type EditorTheme } from '../pine/editor-theme.interface.js'
import { tokenizePine } from '../pine/pine-highlight'

interface Props {
  modelValue: string
  theme: EditorTheme
  errors: readonly PineErrorView[]
  height?: number | undefined
  /** Fill the parent's height instead of the fixed height (the phone
   * editor overlay gives the code area whatever the chrome leaves). */
  fillHeight?: boolean | undefined
  /** 1-based Pine lines carrying debugger breakpoints. */
  breakpoints?: readonly number[] | undefined
  /** 1-based Pine line the debugger halted on, when it halted on a line. */
  haltLine?: number | undefined
  /** Draw the editor's own border and radius. Off when a host panel
   * already frames the editor (the docked console panel), so the
   * two never double the frame. */
  framed?: boolean | undefined
}

const props = withDefaults(defineProps<Props>(), { height: 300, framed: true })

const { t } = useI18n()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  cursor: [line: number, col: number]
  toggleBreakpoint: [line: number]
}>()

const ACCENT = '#9a8ac6'

const _breakpointLines = computed(() => new Set(props.breakpoints ?? []))

const FONT_SIZE = 13
const LINE_HEIGHT = 20
const PAD_X = 12
const PAD_Y = 8

const _scroller = ref<HTMLDivElement | undefined>(undefined)
const _gutterInner = ref<HTMLDivElement | undefined>(undefined)
const _textarea = ref<HTMLTextAreaElement | undefined>(undefined)

const _segments = computed(() => tokenizePine(props.modelValue))
const _lineCount = computed(() => props.modelValue.split('\n').length)
const _errorLines = computed(() => {
  const lines = new Map<number, 'error' | 'warning'>()
  for (const error of props.errors) {
    if (error.line === undefined) {
      continue
    }
    if (error.severity === 'error' || !lines.has(error.line)) {
      lines.set(error.line, error.severity)
    }
  }
  return lines
})

const _fontStyle = {
  fontFamily: 'var(--font-mono)',
  fontSize: `${FONT_SIZE}px`,
  lineHeight: `${LINE_HEIGHT}px`,
  tabSize: 4,
} as const

function _tokenStyle(kind: string): Record<string, string> {
  const style = props.theme.tokens[kind as keyof EditorTheme['tokens']] ?? props.theme.tokens.plain
  return style.italic ? { color: style.color, fontStyle: 'italic' } : { color: style.color }
}

function onScroll(): void {
  const scroller = _scroller.value
  const gutter = _gutterInner.value
  if (scroller && gutter) {
    gutter.style.transform = `translateY(${-scroller.scrollTop}px)`
  }
}

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}

function reportCursor(): void {
  const area = _textarea.value
  if (!area) {
    return
  }
  const upto = props.modelValue.slice(0, area.selectionStart)
  const lines = upto.split('\n')
  emit('cursor', lines.length, (lines[lines.length - 1] ?? '').length + 1)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Tab') {
    return
  }
  // Pine indents with four spaces; insert them instead of moving focus.
  event.preventDefault()
  const area = _textarea.value
  if (!area) {
    return
  }
  const { selectionStart, selectionEnd, value } = area
  const next = `${value.slice(0, selectionStart)}    ${value.slice(selectionEnd)}`
  emit('update:modelValue', next)
  requestAnimationFrame(() => {
    area.selectionStart = selectionStart + 4
    area.selectionEnd = selectionStart + 4
    reportCursor()
  })
}

function scrollToLine(line: number): void {
  const scroller = _scroller.value
  const area = _textarea.value
  if (!scroller || !area) {
    return
  }
  scroller.scrollTop = Math.max(0, (line - 3) * LINE_HEIGHT)
  const lines = props.modelValue.split('\n')
  let offset = 0
  for (let idx = 0; idx < line - 1 && idx < lines.length; idx += 1) {
    offset += (lines[idx] ?? '').length + 1
  }
  area.focus()
  area.selectionStart = offset
  area.selectionEnd = offset
  reportCursor()
}

function restoreCursor(line: number, col: number): void {
  const scroller = _scroller.value
  const area = _textarea.value
  if (!scroller || !area) {
    return
  }
  const lines = props.modelValue.split('\n')
  const targetLine = Math.min(Math.max(1, line), lines.length)
  let offset = 0
  for (let idx = 0; idx < targetLine - 1; idx += 1) {
    offset += (lines[idx] ?? '').length + 1
  }
  offset += Math.min(Math.max(0, col - 1), (lines[targetLine - 1] ?? '').length)
  scroller.scrollTop = Math.max(0, (targetLine - 3) * LINE_HEIGHT)
  area.selectionStart = offset
  area.selectionEnd = offset
  reportCursor()
}

defineExpose({ scrollToLine, restoreCursor })
</script>

<template>
  <div
    class="flex overflow-hidden"
    :class="props.framed ? 'rounded-[var(--radius-card)] border border-border' : ''"
    :style="{
      background: props.theme.background,
      height: props.fillHeight ? '100%' : `${props.height}px`,
      flex: props.fillHeight ? '1 1 auto' : undefined,
      minHeight: props.fillHeight ? '0' : undefined,
    }"
    data-testid="code-editor"
  >
    <div
      class="relative w-12 shrink-0 overflow-hidden border-r"
      :style="{
        background: props.theme.gutterBackground,
        borderColor: props.theme.activeLine,
      }"
    >
      <div ref="_gutterInner" :style="{ paddingTop: `${PAD_Y}px` }">
        <button
          v-for="line in _lineCount"
          :key="line"
          type="button"
          class="flex w-full items-center justify-end gap-1 pr-2"
          :style="{
            height: `${LINE_HEIGHT}px`,
            lineHeight: `${LINE_HEIGHT}px`,
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-caption)',
            color:
              _errorLines.get(line) === 'error'
                ? props.theme.error
                : _errorLines.get(line) === 'warning'
                  ? props.theme.tokens.number.color
                  : props.theme.lineNumber,
          }"
          :data-testid="`gutter-line-${line}`"
          :title="t('pine.codeEditor.toggleBreakpoint', { line })"
          :aria-label="t('pine.codeEditor.toggleBreakpoint', { line })"
          :aria-pressed="_breakpointLines.has(line)"
          @click="emit('toggleBreakpoint', line)"
        >
          <span
            v-if="_breakpointLines.has(line)"
            class="inline-block h-2 w-2 shrink-0 rounded-full"
            :style="{ background: ACCENT }"
            :data-testid="`breakpoint-dot-${line}`"
          />
          <span
            v-if="_errorLines.has(line)"
            class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
            :style="{
              background:
                _errorLines.get(line) === 'error'
                  ? props.theme.error
                  : props.theme.tokens.number.color,
            }"
          />
          <span>{{ line }}</span>
        </button>
      </div>
    </div>
    <div ref="_scroller" class="relative flex-1 overflow-auto" @scroll="onScroll">
      <div class="relative min-h-full" style="min-width: 100%; width: max-content">
        <div
          v-for="[line] in _errorLines"
          :key="`err-${line}`"
          class="pointer-events-none absolute right-0 left-0"
          :style="{
            top: `${PAD_Y + (line - 1) * LINE_HEIGHT}px`,
            height: `${LINE_HEIGHT}px`,
            background: `${props.theme.error}14`,
          }"
        />
        <div
          v-if="props.haltLine !== undefined"
          class="pointer-events-none absolute right-0 left-0"
          :style="{
            top: `${PAD_Y + (props.haltLine - 1) * LINE_HEIGHT}px`,
            height: `${LINE_HEIGHT}px`,
            background: `${ACCENT}2e`,
            borderLeft: `2px solid ${ACCENT}`,
          }"
          data-testid="halt-line-band"
        />
        <pre
          aria-hidden="true"
          class="m-0"
          :style="{
            ..._fontStyle,
            padding: `${PAD_Y}px ${PAD_X}px`,
            color: props.theme.foreground,
          }"
        ><span
          v-for="(segment, index) in _segments"
          :key="index"
          :style="_tokenStyle(segment.kind)"
        >{{ segment.text }}</span></pre>
        <textarea
          ref="_textarea"
          :value="props.modelValue"
          class="absolute inset-0 resize-none overflow-hidden bg-transparent whitespace-pre outline-none"
          :style="{
            ..._fontStyle,
            padding: `${PAD_Y}px ${PAD_X}px`,
            color: 'transparent',
            caretColor: props.theme.caret,
          }"
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          data-testid="code-editor-input"
          :aria-label="t('pine.codeEditor.sourceLabel')"
          @input="onInput"
          @keydown="onKeydown"
          @click="reportCursor"
          @keyup="reportCursor"
          @select="reportCursor"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
textarea::selection {
  background: v-bind('props.theme.selection');
  color: transparent;
}
</style>
