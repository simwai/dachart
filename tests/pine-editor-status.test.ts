import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The strobing Run button (Simon's demo-video report,
// 2027-01-01): the editor's Run button read the pine store's
// one global run status, and every chart pane pass flips that
// status — so during a walk-forward run, each fold winner's
// live-apply (and each single-window preview) re-ran a pane
// study through the same status and the button strobed between
// "Run" and "Running…" for the whole run. The contract now: the
// editor has its own run status, driven only by editor runs;
// pane passes keep the global status (the chart panes' loading
// state reads it, scoped per pane).
const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')

const EDITOR = read('apps/web/src/components/pine-editor.vue')
const STORE = read('apps/web/src/stores/pine-store.ts')
const PANE_PASSES = read('apps/web/src/pine/run-pane-studies.ts')
const CHART_PANE = read('apps/web/src/components/chart-pane.vue')

describe('editor run status is separate from pane-pass status', () => {
  it('the store carries an editor status beside the global one', () => {
    expect(STORE).toContain("const _editorStatus = ref<PineRunStatus>('idle')")
    expect(STORE).toContain('const editorStatus = computed(() => _editorStatus.value)')
    expect(STORE).toContain('async function runEditor(request: PineRunRequest)')
    expect(STORE).toContain("_editorStatus.value = 'running'")
  })

  it('the editor runs through runEditor and reads editorStatus for its button', () => {
    expect(EDITOR).toContain('await pine.runEditor(built.request)')
    expect(EDITOR).not.toContain('await pine.run(built.request)')
    const labels = EDITOR.match(/pine\.editorStatus === 'running'/g) ?? []
    // Two Run buttons (the editor header and the compact bar),
    // each reading the editor status for its label and its
    // disabled state.
    expect(labels.length).toBe(4)
    expect(EDITOR).not.toContain("pine.status === 'running' ? t('pine.editor.running')")
    expect(EDITOR).not.toContain("pine.status !== 'done'")
  })

  it('pane passes still drive the global status the chart loading state reads', () => {
    expect(PANE_PASSES).toContain('await pine.run({')
    expect(CHART_PANE).toContain("pine.status === 'running' && pine.resultPane === props.index")
  })
})
