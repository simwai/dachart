export interface SmtpConfig {
  readonly host: string
  readonly port: number
  readonly user: string | undefined
  readonly password: string | undefined
  /** True for implicit TLS (usually port 465); false starts plain and upgrades via STARTTLS when offered. */
  readonly secure: boolean
}
