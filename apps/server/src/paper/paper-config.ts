import { z } from "zod"

import {
  MAX_PAPER_INSTANCES_PER_USER,
  MAX_RUNNING_PAPER_INSTANCES_GLOBAL,
  MAX_RUNNING_PAPER_INSTANCES_PER_USER,
  PAPER_MAX_RUN_MS,
  PAPER_WARMUP_BARS,
} from "@dachart/shared/paper.js"
import { loadConfig } from "../config.js"
import { type ServerConfig } from "../server-config.js"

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

const DEFAULT_PAPER_PORT = 8791
const DEFAULT_TICK_MS = 30_000

const portSchema = z.number().int().min(1).max(65_535)

function readPort(raw: string | undefined): number {
  if (raw === undefined) {
    return DEFAULT_PAPER_PORT
  }
  const parsed = portSchema.safeParse(Number(raw))
  if (!parsed.success) {
    throw new Error(`DACHART_PAPER_PORT must be an integer between 1 and 65535, got "${raw}"`)
  }
  return parsed.data
}

function readPositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined) {
    return fallback
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`)
  }
  return value
}

export function loadPaperConfig(): PaperConfig {
  const server = loadConfig()
  return {
    server,
    port: readPort(process.env["DACHART_PAPER_PORT"]),
    dbUrl: process.env["DACHART_PAPER_DB_URL"] ?? "file:data/paper.db",
    tickMs: readPositiveInt(
      process.env["DACHART_PAPER_TICK_MS"],
      DEFAULT_TICK_MS,
      "DACHART_PAPER_TICK_MS",
    ),
    warmupBars: readPositiveInt(
      process.env["DACHART_PAPER_WARMUP_BARS"],
      PAPER_WARMUP_BARS,
      "DACHART_PAPER_WARMUP_BARS",
    ),
    maxRunMs: readPositiveInt(
      process.env["DACHART_PAPER_MAX_RUN_MS"],
      PAPER_MAX_RUN_MS,
      "DACHART_PAPER_MAX_RUN_MS",
    ),
    maxRunningPerUser: readPositiveInt(
      process.env["DACHART_PAPER_MAX_RUNNING_PER_USER"],
      MAX_RUNNING_PAPER_INSTANCES_PER_USER,
      "DACHART_PAPER_MAX_RUNNING_PER_USER",
    ),
    maxInstancesPerUser: readPositiveInt(
      process.env["DACHART_PAPER_MAX_INSTANCES_PER_USER"],
      MAX_PAPER_INSTANCES_PER_USER,
      "DACHART_PAPER_MAX_INSTANCES_PER_USER",
    ),
    maxRunningGlobal: readPositiveInt(
      process.env["DACHART_PAPER_MAX_RUNNING_GLOBAL"],
      MAX_RUNNING_PAPER_INSTANCES_GLOBAL,
      "DACHART_PAPER_MAX_RUNNING_GLOBAL",
    ),
  }
}
