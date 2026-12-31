import { type ComputedRef, type Ref } from 'vue'

import type { PaneStudyInstance } from '@dachart/shared/layout.js'

import { type PineInputValue } from '@dachart/shared/pine.js'

export interface StudySettings {
  readonly settingsOpen: Ref<boolean>
  readonly settingsStudy: ComputedRef<PaneStudyInstance | undefined>
  readonly openStudySettings: (instanceId: string) => Promise<void>
  readonly onEditStudyInEditor: () => void
  readonly onStudyInputChange: (id: string, value: PineInputValue) => void
}
