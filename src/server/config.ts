import { z } from "zod"

export interface ServerConfig {
  readonly port: number
  readonly jwtSecret: string
  readonly dbUrl: string
  readonly bybitHostname: string
  readonly binanceHostname: string
  readonly httpsProxy: string | undefined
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
  }
}
