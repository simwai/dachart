import { describe, expect, it } from 'vitest'

import {
  MAX_INDICATOR_PANES,
  buildSubPaneStack,
} from '../apps/web/src/pine/build-sub-pane-stack.js'

describe('buildSubPaneStack', () => {
  it('admits an empty stack', () => {
    expect(buildSubPaneStack([])).toEqual({ admitted: [], capHit: false })
  })

  it('admits up to the cap without a refusal', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const stack = buildSubPaneStack(ids)
    expect(stack.admitted).toEqual(ids)
    expect(stack.capHit).toBe(false)
    expect(MAX_INDICATOR_PANES).toBe(6)
  })

  it('refuses the seventh pane and reports the cap', () => {
    const stack = buildSubPaneStack(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    expect(stack.admitted).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(stack.capHit).toBe(true)
  })
})
