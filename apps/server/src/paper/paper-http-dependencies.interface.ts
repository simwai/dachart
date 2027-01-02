import type { PaperService } from './paper-service.js'

export interface PaperHttpDependencies {
  readonly service: PaperService
  readonly jwtSecret: string
  /** Wall-clock start of this process; the health line reports an
   * interruption honestly instead of pretending continuity. */
  readonly startedAtMs: number
}
