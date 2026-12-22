<script setup lang="ts">
// The settings form generated from a script's `input.*` definitions, the
// way TradingView builds its Settings dialog from the same declarations.
// Control choice follows the engine's InputView: options -> select,
// minval/maxval -> bounded number, bool -> checkbox, source -> read-only
// (engine 0.2.2 cannot override a source input; see the pine store).

import { computed } from "vue";

import type { PineInputValue, PineInputView } from "../../shared/pine.js";

interface Props {
  inputs: readonly PineInputView[];
  values: Readonly<Record<string, PineInputValue>>;
}

const props = defineProps<Props>();

const emit = defineEmits<{ change: [id: string, value: PineInputValue] }>();

interface InputGroup {
  readonly name: string | undefined;
  readonly inputs: readonly PineInputView[];
}

const _groups = computed<InputGroup[]>(() => {
  const groups: InputGroup[] = [];
  for (const input of props.inputs) {
    const last = groups[groups.length - 1];
    if (last && last.name === input.group) {
      groups[groups.length - 1] = { name: last.name, inputs: [...last.inputs, input] };
    } else {
      groups.push({ name: input.group, inputs: [input] });
    }
  }
  return groups;
});

function valueOf(input: PineInputView): PineInputValue {
  return props.values[input.id] ?? input.currentValue;
}

function onNumber(input: PineInputView, event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  const parsed = input.type === "integer" ? Number.parseInt(raw, 10) : Number.parseFloat(raw);
  if (!Number.isNaN(parsed)) {
    emit("change", input.id, parsed);
  }
}

function onText(input: PineInputView, event: Event): void {
  emit("change", input.id, (event.target as HTMLInputElement | HTMLSelectElement).value);
}

function onBool(input: PineInputView, event: Event): void {
  emit("change", input.id, (event.target as HTMLInputElement).checked);
}

function isNumberInput(input: PineInputView): boolean {
  return input.type === "integer" || input.type === "float";
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="script-inputs">
    <div v-for="(group, groupIndex) in _groups" :key="groupIndex" class="flex flex-col gap-1.5">
      <h4 v-if="group.name" class="text-[11px] font-semibold tracking-wide text-muted uppercase">
        {{ group.name }}
      </h4>
      <label
        v-for="input in group.inputs"
        :key="input.id"
        class="flex items-center justify-between gap-3 text-[13px]"
        :title="input.tooltip"
      >
        <span class="text-fg">{{ input.title }}</span>
        <input
          v-if="input.type === 'bool'"
          type="checkbox"
          class="h-4 w-4 shrink-0 accent-(--color-accent)"
          :checked="valueOf(input) === true"
          :data-testid="`input-${input.id}`"
          @change="onBool(input, $event)"
        />
        <select
          v-else-if="input.options && input.options.length > 0"
          class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-[13px] text-fg"
          :value="String(valueOf(input))"
          :data-testid="`input-${input.id}`"
          @change="onText(input, $event)"
        >
          <option v-for="option in input.options" :key="String(option)" :value="String(option)">
            {{ String(option) }}
          </option>
        </select>
        <select
          v-else-if="input.type === 'source'"
          class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-[13px] text-muted"
          disabled
          :title="'Source inputs run with the script\u2019s declared default in this engine version.'"
          :data-testid="`input-${input.id}`"
        >
          <option>As scripted</option>
        </select>
        <input
          v-else-if="isNumberInput(input)"
          type="number"
          class="numeric w-28 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-[13px] text-fg"
          :value="Number(valueOf(input))"
          :min="input.minval"
          :max="input.maxval"
          :step="input.step ?? (input.type === 'integer' ? 1 : 'any')"
          :data-testid="`input-${input.id}`"
          @change="onNumber(input, $event)"
        />
        <input
          v-else
          type="text"
          class="w-44 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-1 text-[13px] text-fg"
          :value="String(valueOf(input))"
          :data-testid="`input-${input.id}`"
          @change="onText(input, $event)"
        />
      </label>
    </div>
    <p v-if="props.inputs.length === 0" class="text-[13px] text-muted">
      This script declares no inputs.
    </p>
  </div>
</template>
