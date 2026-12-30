import { ref, type Ref } from "vue"

import { readPineFile } from "../pine/open-file"
import { useAuthStore } from "../stores/auth-store"
import { usePineStore } from "../stores/pine-store"

export interface ScriptFileOps {
  readonly fileInput: Ref<HTMLInputElement | undefined>
  readonly openError: Ref<string | undefined>
  readonly dragActive: Ref<boolean>
  readonly openFile: () => void
  readonly onFilePicked: (event: Event) => Promise<void>
  readonly onDragOver: (event: DragEvent) => void
  readonly onDragLeave: (event: DragEvent) => void
  readonly onDrop: (event: DragEvent) => Promise<void>
  readonly save: () => Promise<void>
  readonly saveAs: () => Promise<void>
  readonly removeScript: () => Promise<void>
}

/**
 * The editor's file operations: opening a script from disk (picker
 * input and drag-and-drop share the load path) and the save /
 * save-as / delete actions against the script library.
 */
export function useScriptFileOps(): ScriptFileOps {
  const auth = useAuthStore()
  const pine = usePineStore()

  const fileInput = ref<HTMLInputElement | undefined>(undefined)
  const openError = ref<string | undefined>(undefined)
  const dragActive = ref(false)

  async function loadLocalFile(file: File): Promise<void> {
    const opened = await readPineFile(file)
    if (!opened.ok) {
      openError.value = opened.error.message
      return
    }
    openError.value = undefined
    pine.newDraft(opened.value.source, opened.value.title)
  }

  function openFile(): void {
    fileInput.value?.click()
  }

  async function onFilePicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    // Resetting the value lets the same file be picked again after
    // it was closed or edited on disk; without it the browser
    // suppresses the event.
    input.value = ""
    if (file) {
      await loadLocalFile(file)
    }
  }

  function onDragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes("Files")) {
      dragActive.value = true
    }
  }

  function onDragLeave(event: DragEvent): void {
    if (event.currentTarget === event.target) {
      dragActive.value = false
    }
  }

  async function onDrop(event: DragEvent): Promise<void> {
    dragActive.value = false
    const file = event.dataTransfer?.files[0]
    if (file) {
      await loadLocalFile(file)
    }
  }

  async function save(): Promise<void> {
    await pine.save(auth.accessToken)
  }

  async function saveAs(): Promise<void> {
    await pine.saveAs(auth.accessToken)
  }

  async function removeScript(): Promise<void> {
    await pine.remove(auth.accessToken)
  }

  return {
    fileInput,
    openError,
    dragActive,
    openFile,
    onFilePicked,
    onDragOver,
    onDragLeave,
    onDrop,
    save,
    saveAs,
    removeScript,
  }
}
