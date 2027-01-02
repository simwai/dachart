import { type ServerConfig } from '../server-config.interface.js'

export interface PaperConfig {
  readonly server: ServerConfig
  readonly port: number
  readonly dbUrl: string
  readonly tickMs: number
  readonly warmupBars: number
  readonly maxRunMs: number
  readonly maxRunningPerUser: number
  readonly maxInstancesPerUser: number
  readonly maxRunningGlobal: number
}
