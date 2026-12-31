<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { PineInputValue } from '@dachart/shared/pine.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.js'

import { useTimePlacementStore } from '../stores/time-placement-store'
import SymbolInput from './symbol-input.vue'

interface Props {
  inputs: readonly PineInputView[]
  values: Readonly<Record<string, PineInputValue>>
  /** Read-only rendering: every field disabled. The settings
   * sheet uses it while an optimisation job's live preview owns
   * the instance's settings. */
  disabled?: boolean
}

const props = defineProps<Props>()

const { t } = useI18n()

const emit = defineEmits<{ change: [id: string, value: PineInputValue] }>()

const placement = useTimePlacementStore()

interface InputGroup {
  readonly name: string | undefined
  /** Rows of the group: one input per row, except a run of inputs
   * sharing an `inline` name, which forms a single row. */
  readonly rows: readonly (readonly PineInputView[])[]
}

const _groups = computed<InputGroup[]>(() => {
  const groups: InputGroup[] = []
  for (const input of props.inputs) {
    const last = groups[groups.length - 1]
    if (!last || last.name !== input.group) {
      groups.push({ name: input.group, rows: [[input]] })
      continue
    }
    const lastRow = last.rows[last.rows.length - 1]
    const lastInput = lastRow?.[lastRow.length - 1]
    if (input.inline !== undefined && lastInput?.inline === input.inline && lastRow !== undefined) {
      groups[groups.length - 1] = {
        name: last.name,
        rows: [...last.rows.slice(0, -1), [...lastRow, input]],
      }
    } else {
      groups[groups.length - 1] = { name: last.name, rows: [...last.rows, [input]] }
    }
  }
  return groups
})

function valueOf(input: PineInputView): PineInputValue {
  return props.values[input.id] ?? input.currentValue
}

function onNumber(input: PineInputView, event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  const parsed = input.type === 'integer' ? Number.parseInt(raw, 10) : Number.parseFloat(raw)
  if (!Number.isNaN(parsed)) {
    emit('change', input.id, parsed)
  }
}

function onText(input: PineInputView, event: Event): void {
  emit('change', input.id, (event.target as HTMLInputElement | HTMLSelectElement).value)
}

function onBool(input: PineInputView, event: Event): void {
  emit('change', input.id, (event.target as HTMLInputElement).checked)
}

function isNumberInput(input: PineInputView): boolean {
  return input.type === 'integer' || input.type === 'float'
}

// The engine stores a colour as #RRGGBBAA; the native picker speaks
// #RRGGBB, so the picker edits the RGB half and the paired text
// field carries the full value including alpha.
function colorPickerValue(input: PineInputView): string {
  const raw = String(valueOf(input))
  const match = /^#([0-9a-fA-F]{6})/.exec(raw)
  return match ? `#${match[1]}` : '#000000'
}

function onColorPicker(input: PineInputView, event: Event): void {
  const rgb = (event.target as HTMLInputElement).value
  const raw = String(valueOf(input))
  const alpha = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})$/.exec(raw)?.[1] ?? ''
  emit('change', input.id, `${rgb}${alpha}`)
}

// Pine timeframe spellings for the resolution dropdown, ascending;
// the current value joins the list when a script declares one
// outside it, so the control never hides the script's own choice.
const TIMEFRAME_SPELLINGS: readonly string[] = [
  '1S',
  '5S',
  '15S',
  '30S',
  '1',
  '3',
  '5',
  '15',
  '30',
  '45',
  '60',
  '120',
  '180',
  '240',
  '360',
  '720',
  'D',
  'W',
  'M',
  '12M',
]

function timeframeOptions(input: PineInputView): readonly string[] {
  const current = String(valueOf(input))
  return TIMEFRAME_SPELLINGS.includes(current)
    ? TIMEFRAME_SPELLINGS
    : [...TIMEFRAME_SPELLINGS, current]
}

// input.time values are epoch ms; the datetime control speaks local
// 'YYYY-MM-DDTHH:mm'. A value of 0 is Pine's unset time and shows as
// an empty field.
function timeFieldValue(input: PineInputView): string {
  const raw = valueOf(input)
  const ms = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(ms) || ms === 0) {
    return ''
  }
  const date = new Date(ms)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function onTimeField(input: PineInputView, event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  if (raw === '') {
    emit('change', input.id, 0)
    return
  }
  const ms = new Date(raw).getTime()
  if (Number.isFinite(ms)) {
    emit('change', input.id, ms)
  }
}

function onPlaceOnChart(input: PineInputView): void {
  if (placement.armedInputId === input.id) {
    placement.cancel()
    return
  }
  placement.arm(input.id, (timeMs) => emit('change', input.id, timeMs))
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="script-inputs">
    <div v-for="(group, groupIndex) in _groups" :key="groupIndex" class="flex flex-col gap-1.5">
      <h4 v-if="group.name" class="text-caption font-semibold tracking-label text-muted uppercase">
        {{ group.name }}
      </h4>
      <div
        v-for="(row, rowIndex) in group.rows"
        :key="rowIndex"
        class="flex flex-wrap items-start gap-x-4 gap-y-1.5"
      >
        <label
          v-for="input in row"
          :key="input.id"
          class="flex items-center justify-between gap-3 text-body max-[768px]:flex-col max-[768px]:items-stretch max-[768px]:gap-1"
          :class="[
            input.type === 'bool' ? 'max-[1100px]:min-h-11' : '',
            row.length > 1 ? 'min-w-40 flex-1' : 'w-full',
          ]"
          :title="input.tooltip"
        >
          <span class="text-fg">{{ input.title }}</span>
          <input
            v-if="input.type === 'bool'"
            type="checkbox"
            class="h-4 w-4 shrink-0 accent-(--color-accent)"
            :checked="valueOf(input) === true"
            :disabled="props.disabled"
            :data-testid="`input-${input.id}`"
            @change="onBool(input, $event)"
          />
          <select
            v-else-if="input.type === 'resolution'"
            class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg max-[768px]:w-full"
            :value="String(valueOf(input))"
            :disabled="props.disabled"
            :data-testid="`input-${input.id}`"
            @change="onText(input, $event)"
          >
            <option v-for="option in timeframeOptions(input)" :key="option" :value="option">
              {{ option }}
            </option>
          </select>
          <select
            v-else-if="input.options && input.options.length > 0"
            class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg max-[768px]:w-full"
            :value="String(valueOf(input))"
            :disabled="props.disabled"
            :data-testid="`input-${input.id}`"
            @change="onText(input, $event)"
          >
            <option v-for="option in input.options" :key="String(option)" :value="String(option)">
              {{ String(option) }}
            </option>
          </select>
          <select
            v-else-if="input.type === 'source'"
            class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-muted max-[768px]:w-full"
            disabled
            :title="t('pine.inputs.sourceDefaultNote')"
            :data-testid="`input-${input.id}`"
          >
            <option>{{ t('pine.inputs.asScripted') }}</option>
          </select>
          <SymbolInput
            v-else-if="input.type === 'symbol'"
            :value="String(valueOf(input))"
            :placeholder="t('pine.inputs.symbolPlaceholder')"
            :disabled="props.disabled"
            :testid="`input-${input.id}`"
            @change="emit('change', input.id, $event)"
          />
          <span
            v-else-if="input.type === 'color'"
            class="flex shrink-0 items-center gap-1.5 max-[768px]:w-full"
          >
            <input
              type="color"
              class="h-7 w-9 shrink-0 cursor-pointer rounded-md border border-border bg-surface-muted p-0.5"
              :value="colorPickerValue(input)"
              :disabled="props.disabled"
              :data-testid="`input-${input.id}-picker`"
              @input="onColorPicker(input, $event)"
            />
            <input
              type="text"
              class="w-24 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg"
              :value="String(valueOf(input))"
              :disabled="props.disabled"
              :data-testid="`input-${input.id}`"
              @change="onText(input, $event)"
            />
          </span>
          <span
            v-else-if="input.type === 'time'"
            class="flex shrink-0 items-center gap-1.5 max-[768px]:w-full"
          >
            <input
              type="datetime-local"
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg"
              :value="timeFieldValue(input)"
              :disabled="props.disabled"
              :data-testid="`input-${input.id}`"
              @change="onTimeField(input, $event)"
            />
            <button
              v-if="input.confirm === true"
              type="button"
              class="shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-caption text-fg"
              :data-testid="`input-${input.id}-place`"
              :disabled="props.disabled"
              @click.prevent="onPlaceOnChart(input)"
            >
              {{
                placement.armedInputId === input.id
                  ? t('pine.inputs.placingOnChart')
                  : t('pine.inputs.placeOnChart')
              }}
            </button>
          </span>
          <input
            v-else-if="isNumberInput(input)"
            type="number"
            class="numeric w-28 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg max-[768px]:w-full"
            :value="Number(valueOf(input))"
            :disabled="props.disabled"
            :min="input.minval"
            :max="input.maxval"
            :step="input.step ?? (input.type === 'integer' ? 1 : 'any')"
            :data-testid="`input-${input.id}`"
            @change="onNumber(input, $event)"
          />
          <input
            v-else
            type="text"
            class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg max-[768px]:w-full"
            :value="String(valueOf(input))"
            :disabled="props.disabled"
            :data-testid="`input-${input.id}`"
            @change="onText(input, $event)"
          />
        </label>
      </div>
    </div>
    <p v-if="props.inputs.length === 0" class="text-body text-muted">
      {{ t('pine.inputs.noInputs') }}
    </p>
  </div>
</template>
