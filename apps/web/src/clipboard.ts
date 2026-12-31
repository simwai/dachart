import { err, from, ok, type Result } from "super-result"

// The two ways a page can put text on the clipboard, injected so the
// fallback order stays testable without a DOM.
export interface ClipboardWriters {
  readonly writeText: ((text: string) => Promise<void>) | undefined
  readonly legacyCopy: ((text: string) => boolean) | undefined
}

// The Clipboard API only exists in secure contexts, and DaChart is
// routinely reached through tunnel origins and in-app webviews where it
// is missing entirely or rejects at call time; selecting a temporary
// textarea is the only copy path those contexts still honour.
function legacyCopyViaSelection(text: string): boolean {
  const area = document.createElement("textarea")
  area.value = text
  area.setAttribute("readonly", "")
  // select() only takes effect on a rendered element, so the textarea
  // joins the page for the duration of the copy; fixed positioning and
  // zero opacity keep that round-trip invisible and layout-neutral.
  area.style.position = "fixed"
  area.style.opacity = "0"
  document.body.appendChild(area)
  area.select()
  const copied = document.execCommand("copy")
  area.remove()
  return copied
}

function browserWriters(): ClipboardWriters {
  // lib.dom types navigator.clipboard as always present, but insecure
  // contexts leave it undefined at runtime, so presence is checked here
  // rather than trusted from the type.
  const clipboard = "clipboard" in navigator ? navigator.clipboard : undefined
  return {
    writeText: clipboard ? clipboard.writeText.bind(clipboard) : undefined,
    legacyCopy: typeof document !== "undefined" ? legacyCopyViaSelection : undefined,
  }
}

export async function copyTextToClipboard(
  text: string,
  writers: ClipboardWriters = browserWriters(),
): Promise<Result<void, Error>> {
  const { writeText, legacyCopy } = writers
  if (writeText !== undefined) {
    const written = await from(writeText(text))
    if (written.ok) {
      return ok(undefined)
    }
  }
  if (legacyCopy !== undefined) {
    const copied = from(() => legacyCopy(text))
    if (copied.ok && copied.value) {
      return ok(undefined)
    }
  }
  return err(new Error("Copying to the clipboard is not available in this browser."))
}
