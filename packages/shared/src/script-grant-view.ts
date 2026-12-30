import { type ScriptGrantLevel } from "./share.js"

export interface ScriptGrantView {
  readonly id: string
  readonly scriptId: string
  readonly granteeUserId: string
  readonly granteeEmail: string
  readonly level: ScriptGrantLevel
  readonly createdAt: string
  readonly revokedAt: string | null
}
