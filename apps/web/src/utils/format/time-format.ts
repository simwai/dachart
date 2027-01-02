import { formatDateTime } from '../../i18n'

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

// UTC ISO minute precision, e.g. "2026-12-28 08:30": the format the
// chart-side surfaces (data window, tester, debugger) all read times in.
export function formatIsoMinute(timeMs: number): string {
  return new Date(timeMs).toISOString().slice(0, 16).replace('T', ' ')
}

export function formatLocaleTimeMs(timeMs: number): string {
  return formatDateTime(new Date(timeMs))
}

// Server timestamps arrive as epoch-second strings (the API token and
// result records carry them that way); the views render them locally.
export function formatEpochSeconds(epochSeconds: string): string {
  return formatDateTime(new Date(Number(epochSeconds) * 1000))
}
