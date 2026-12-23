// Server configuration from the environment only (never hardcoded secrets).
// Startup validation runs before any externally visible side effect: a missing
// or malformed required setting exits non-zero and names the setting
// (14-app-lifecycle).

export interface ServerConfig {
  readonly port: number;
  readonly jwtSecret: string;
  readonly dbUrl: string;
  readonly bybitHostname: string;
  /** Egress proxy URL for the data adapters, if the network requires one. */
  readonly httpsProxy: string | undefined;
}

const MIN_JWT_SECRET_LENGTH = 32;

function loadDotEnv(): void {
  // Platform feature before a dependency: Node >= 20.12 loads .env natively.
  // A missing file is fine -- the process environment is the primary source.
  try {
    process.loadEnvFile(".env");
  } catch {
    // No .env file present; configuration comes from the process environment.
  }
}

function readPort(raw: string | undefined): number {
  if (raw === undefined) {
    return 8787;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`DACHART_PORT must be an integer between 1 and 65535, got "${raw}"`);
  }
  return port;
}

/** Read and validate the full configuration; throws with the setting named. */
export function loadConfig(): ServerConfig {
  loadDotEnv();
  const jwtSecret = process.env["DACHART_JWT_SECRET"];
  if (jwtSecret === undefined || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `DACHART_JWT_SECRET is required and must be at least ${MIN_JWT_SECRET_LENGTH} characters`,
    );
  }
  return {
    port: readPort(process.env["DACHART_PORT"]),
    jwtSecret,
    dbUrl: process.env["DACHART_DB_URL"] ?? "file:data/dachart.db",
    bybitHostname: process.env["DACHART_BYBIT_HOSTNAME"] ?? "bybit.com",
    httpsProxy: process.env["HTTPS_PROXY"] ?? process.env["https_proxy"],
  };
}
