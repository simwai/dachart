import { type SmtpConfig } from './smtp-config.interface.js'

export interface ServerConfig {
  readonly port: number
  readonly jwtSecret: string
  readonly dbUrl: string
  readonly bybitHostname: string
  readonly binanceHostname: string
  readonly httpsProxy: string | undefined
  readonly publicBaseUrl: string | undefined
  /** Account emails (lowercase) that may read the feedback inbox. Empty means nobody can. */
  readonly adminEmails: readonly string[]
  /** Undefined until an SMTP host is configured; reset mail then only logs server-side. */
  readonly smtp: SmtpConfig | undefined
  readonly mailFrom: string | undefined
}
