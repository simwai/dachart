<script setup lang="ts">
import { PhCaretDown, PhCaretUp, PhTable } from '@phosphor-icons/vue'
import { computed, ref, type CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineTableCellView } from '@dachart/shared/pine-table-cell-view.interface.js'
import { type PineTableView } from '@dachart/shared/pine-table-view.interface.js'
import { buildTableGrid } from '../pine/table-grid'
import { useLayoutMode } from '../composables/use-layout-mode.js'

interface Props {
  /** The script's name, shown as the heading. */
  heading: string
  tables: readonly PineTableView[]
}

const props = defineProps<Props>()

const { t } = useI18n()

const { isPhone } = useLayoutMode()

// A phone pane is mostly chart: like the strategy tester, this panel
// starts folded there so the tables never push the plot off screen.
const _expanded = ref(!isPhone.value)

const TEXT_SIZE_PX: Readonly<Record<string, number>> = {
  tiny: 10,
  small: 11,
  normal: 13,
  large: 15,
  huge: 18,
}

const _grids = computed(() => props.tables.map((table) => buildTableGrid(table)))

function tableStyle(table: PineTableView): CSSProperties {
  const style: CSSProperties = {}
  if (table.backgroundColor !== undefined) {
    style.backgroundColor = table.backgroundColor
  }
  if (table.borderWidth !== undefined && table.borderWidth > 0) {
    style.border = `${table.borderWidth}px solid ${table.borderColor ?? 'transparent'}`
  }
  return style
}

function frameStyle(table: PineTableView): CSSProperties {
  if (table.frameWidth === undefined || table.frameWidth <= 0) {
    return {}
  }
  return {
    border: `${table.frameWidth}px solid ${table.frameColor ?? 'transparent'}`,
    padding: `${table.frameWidth}px`,
  }
}

function cellStyle(cell: PineTableCellView | undefined, table: PineTableView): CSSProperties {
  const style: CSSProperties = {}
  if (cell?.backgroundColor !== undefined) {
    style.backgroundColor = cell.backgroundColor
  }
  // A cell written only through `table.cell_set_*` calls carries no
  // colour or size of its own; TradingView resolves it through the
  // table's defaults, so the cascade is cell, then table, then the
  // inherited theme colour (no style set at all).
  const textColor = cell?.textColor ?? table.textColor
  if (textColor !== undefined) {
    style.color = textColor
  }
  style.fontSize = `${TEXT_SIZE_PX[cell?.textSize ?? table.textSize ?? 'normal'] ?? 13}px`
  style.textAlign =
    cell?.textHAlign === 'left' || cell?.textHAlign === 'right' ? cell.textHAlign : 'center'
  // The engine names the middle "center"; CSS calls it "middle".
  style.verticalAlign =
    cell?.textVAlign === 'top' ? 'top' : cell?.textVAlign === 'bottom' ? 'bottom' : 'middle'
  if (table.borderWidth !== undefined && table.borderWidth > 0) {
    style.border = `${table.borderWidth}px solid ${table.borderColor ?? 'transparent'}`
  }
  return style
}
</script>

<template>
  <section
    class="flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2"
    data-testid="pine-tables"
  >
    <header class="flex items-center gap-2">
      <PhTable :size="14" aria-hidden="true" class="shrink-0 text-muted" />
      <h3 class="min-w-0 truncate text-body font-semibold">{{ props.heading }}</h3>
      <span class="shrink-0 text-caption text-muted">{{ t('pine.tables.title') }}</span>
      <button
        type="button"
        class="ml-auto flex min-h-8 items-center gap-1 rounded border border-border px-2 py-1 text-label text-muted outline-none focus:border-accent"
        data-testid="tables-collapse-toggle"
        :aria-expanded="_expanded"
        :aria-label="t('pine.tables.togglePanel')"
        @click="_expanded = !_expanded"
      >
        <PhCaretUp v-if="_expanded" :size="14" aria-hidden="true" />
        <PhCaretDown v-else :size="14" aria-hidden="true" />
        {{ _expanded ? t('pine.tables.hide') : t('pine.tables.show') }}
      </button>
    </header>
    <template v-if="_expanded">
      <div
        v-for="(table, tableIndex) in props.tables"
        :key="table.id"
        class="min-w-0 overflow-x-auto"
        :style="frameStyle(table)"
        :data-testid="`pine-table-frame-${tableIndex}`"
      >
        <table
          class="border-collapse"
          :style="tableStyle(table)"
          :data-testid="`pine-table-${tableIndex}`"
        >
          <tbody>
            <tr v-for="(slots, rowIndex) in _grids[tableIndex]" :key="rowIndex">
              <template v-for="slot in slots" :key="slot.column">
                <td
                  v-if="!slot.covered"
                  :colspan="slot.colSpan"
                  :rowspan="slot.rowSpan"
                  class="px-1.5 py-0.5 whitespace-pre-wrap"
                  :style="cellStyle(slot.cell, table)"
                  :title="slot.cell?.tooltip"
                  :data-testid="`pine-table-${tableIndex}-cell-${slot.column}-${slot.row}`"
                >
                  {{ slot.cell?.text ?? '' }}
                </td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
