import { type ScriptKind } from '@dachart/shared/script-kind.type.js'

export interface ScriptRecord {
  readonly id: number
  readonly name: string
  readonly kind: ScriptKind | undefined
  readonly source: string
  readonly createdAt: string
  readonly updatedAt: string
}
