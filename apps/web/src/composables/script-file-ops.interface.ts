import { type Ref } from 'vue'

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
