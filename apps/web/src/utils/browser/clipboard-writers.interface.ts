// The two ways a page can put text on the clipboard, injected so the
// fallback order stays testable without a DOM.
export interface ClipboardWriters {
  readonly writeText: ((text: string) => Promise<void>) | undefined
  readonly legacyCopy: ((text: string) => boolean) | undefined
}
