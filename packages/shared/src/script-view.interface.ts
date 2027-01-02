import { type ScriptKind } from './script-kind.js'

export interface ScriptView {
  readonly id: string
  readonly name: string
  readonly kind?: ScriptKind | undefined
  readonly source: string
  readonly createdAt: string
  readonly updatedAt: string
}
