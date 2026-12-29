import { z } from "zod"

export interface SmtpConfig {
  readonly host: string
  readonly port: number
  readonly user: string | undefined
  readonly password: string | undefined
  /** True for implicit TLS (usually port 465); false starts plain and upgrades via STARTTLS when offered. */
  readonly secure: boolean
}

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

const MIN_JWT_SECRET_LENGTH = 32

const portSchema = z.number().int().min(1).max(65_535)

// Every field except the JWT secret accepts any string or falls back to a
// default, so a failed parse of this schema is always the secret's failure
// and is reported with the secret's message below.
const envSchema = z.object({
  DACHART_JWT_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH),
  DACHART_DB_URL: z.string().default("file:data/dachart.db"),
  DACHART_BYBIT_HOSTNAME: z.string().default("bybit.com"),
  // api.binance.com refuses this network's location (HTTP 451); the
  // official public-data host serves the same spot market data.
  DACHART_BINANCE_HOSTNAME: z.string().default("data-api.binance.vision"),
  HTTPS_PROXY: z.string().optional(),
  https_proxy: z.string().optional(),
  // The public origin share links are built on when set (for example
  // https://dachart.investomatico.com). Unset, share URLs fall back to
  // the origin of the request that creates them.
  DACHART_PUBLIC_BASE_URL: z.string().optional(),
  // Comma-separated account emails allowed to read the feedback inbox.
  DACHART_ADMIN_EMAILS: z.string().optional(),
  // Outgoing mail for password resets. Without a host there is no mail
  // transport at all: reset links are logged server-side only.
  DACHART_SMTP_HOST: z.string().optional(),
  DACHART_SMTP_USER: z.string().optional(),
  DACHART_SMTP_PASSWORD: z.string().optional(),
  DACHART_SMTP_SECURE: z.string().optional(),
  DACHART_MAIL_FROM: z.string().optional(),
})

function loadDotEnv(): void {
  // Node >= 20.12 loads .env natively, so no dotenv dependency.
  try {
    process.loadEnvFile(".env")
  } catch {
    // loadEnvFile throws when .env is absent; absence is legitimate because
    // the process environment is the primary source.
  }
}

function readPort(raw: string | undefined): number {
  if (raw === undefined) {
    return 8787
  }
  const parsed = portSchema.safeParse(Number(raw))
  if (!parsed.success) {
    throw new Error(`DACHART_PORT must be an integer between 1 and 65535, got "${raw}"`)
  }
  return parsed.data
}

function readSmtpPort(raw: string | undefined): number {
  if (raw === undefined) {
    return 587
  }
  const parsed = portSchema.safeParse(Number(raw))
  if (!parsed.success) {
    throw new Error(`DACHART_SMTP_PORT must be an integer between 1 and 65535, got "${raw}"`)
  }
  return parsed.data
}

function readSmtp(env: z.infer<typeof envSchema>): SmtpConfig | undefined {
  if (env.DACHART_SMTP_HOST === undefined || env.DACHART_SMTP_HOST === "") {
    return undefined
  }
  const port = readSmtpPort(process.env["DACHART_SMTP_PORT"])
  return {
    host: env.DACHART_SMTP_HOST,
    port,
    user: env.DACHART_SMTP_USER,
    password: env.DACHART_SMTP_PASSWORD,
    // Port 465 is implicit TLS by convention; an explicit value wins.
    secure:
      env.DACHART_SMTP_SECURE !== undefined ? env.DACHART_SMTP_SECURE === "true" : port === 465,
  }
}

export function loadConfig(): ServerConfig {
  loadDotEnv()
  const env = envSchema.safeParse(process.env)
  if (!env.success) {
    throw new Error(
      `DACHART_JWT_SECRET is required and must be at least ${MIN_JWT_SECRET_LENGTH} characters`,
    )
  }
  return {
    port: readPort(process.env["DACHART_PORT"]),
    jwtSecret: env.data.DACHART_JWT_SECRET,
    dbUrl: env.data.DACHART_DB_URL,
    bybitHostname: env.data.DACHART_BYBIT_HOSTNAME,
    binanceHostname: env.data.DACHART_BINANCE_HOSTNAME,
    httpsProxy: env.data.HTTPS_PROXY ?? env.data.https_proxy,
    publicBaseUrl: env.data.DACHART_PUBLIC_BASE_URL,
    adminEmails: (env.data.DACHART_ADMIN_EMAILS ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry !== ""),
    smtp: readSmtp(env.data),
    mailFrom: env.data.DACHART_MAIL_FROM,
  }
}
