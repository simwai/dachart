import { describe, expect, it, vi } from 'vitest'

import { copyTextToClipboard } from '../apps/web/src/utils/browser/clipboard.js'
import { type ClipboardWriters } from '../apps/web/src/utils/browser/clipboard-writers.interface.js'

const TOKEN = 'dct_test_token_value'

function writers(partial: Partial<ClipboardWriters>): ClipboardWriters {
  return { writeText: undefined, legacyCopy: undefined, ...partial }
}

describe('copyTextToClipboard', () => {
  it('copies through the Clipboard API and never touches the legacy path', async () => {
    const writeText = vi.fn(async (): Promise<void> => undefined)
    const legacyCopy = vi.fn((): boolean => true)

    const result = await copyTextToClipboard(TOKEN, writers({ writeText, legacyCopy }))

    expect(result.ok).toBe(true)
    expect(writeText).toHaveBeenCalledExactlyOnceWith(TOKEN)
    expect(legacyCopy).not.toHaveBeenCalled()
  })

  it('uses the legacy path when the Clipboard API is absent', async () => {
    const legacyCopy = vi.fn((): boolean => true)

    const result = await copyTextToClipboard(TOKEN, writers({ legacyCopy }))

    expect(result.ok).toBe(true)
    expect(legacyCopy).toHaveBeenCalledExactlyOnceWith(TOKEN)
  })

  it('falls back to the legacy path when the Clipboard API rejects', async () => {
    const writeText = vi.fn(async (): Promise<void> => {
      throw new Error('permission denied')
    })
    const legacyCopy = vi.fn((): boolean => true)

    const result = await copyTextToClipboard(TOKEN, writers({ writeText, legacyCopy }))

    expect(result.ok).toBe(true)
    expect(legacyCopy).toHaveBeenCalledExactlyOnceWith(TOKEN)
  })

  it('fails when the legacy path reports no copy', async () => {
    const legacyCopy = vi.fn((): boolean => false)

    const result = await copyTextToClipboard(TOKEN, writers({ legacyCopy }))

    expect(result.ok).toBe(false)
  })

  it('fails when the legacy path throws', async () => {
    const legacyCopy = vi.fn((): boolean => {
      throw new Error('execCommand unavailable')
    })

    const result = await copyTextToClipboard(TOKEN, writers({ legacyCopy }))

    expect(result.ok).toBe(false)
  })

  it('fails when no copy path exists at all', async () => {
    const result = await copyTextToClipboard(TOKEN, writers({}))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(Error)
    }
  })
})
