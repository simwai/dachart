import type { ColorinoBrowserInterface, LogLevel } from 'colorino'

/**
 * The web app's one logger (Simon's rule, 2026-12-31: colorino instead
 * of raw console calls). colorino's browser build reads `window` at
 * module scope, so a static import would crash every non-browser
 * context this module is loaded in (the node-environment test suite,
 * build tooling). The wrapper therefore starts on a plain
 * console-backed delegate with the same level methods and filtering,
 * and swaps in the real colorino instance as soon as its dynamic
 * import lands in an actual browser; where the import cannot run, the
 * fallback simply stays in charge and nothing breaks.
 */
type Logger = Pick<
  ColorinoBrowserInterface,
  'log' | 'info' | 'warn' | 'error' | 'debug' | 'trace' | 'setLevel' | 'getLevel'
>

const severity: Readonly<Record<string, number>> = {
  trace: 0,
  debug: 1,
  log: 2,
  info: 3,
  warn: 4,
  error: 5,
}

let currentLevel: LogLevel = 'trace'

function passes(level: string): boolean {
  return (severity[level] ?? 2) >= (severity[currentLevel] ?? 0)
}

const fallback: Logger = {
  log: (...args: unknown[]) => {
    if (passes('log')) globalThis.console.log(...args)
  },
  info: (...args: unknown[]) => {
    if (passes('info')) globalThis.console.info(...args)
  },
  warn: (...args: unknown[]) => {
    if (passes('warn')) globalThis.console.warn(...args)
  },
  error: (...args: unknown[]) => {
    if (passes('error')) globalThis.console.error(...args)
  },
  debug: (...args: unknown[]) => {
    if (passes('debug')) globalThis.console.debug(...args)
  },
  trace: (...args: unknown[]) => {
    if (passes('trace')) globalThis.console.trace(...args)
  },
  setLevel: (level: LogLevel) => {
    currentLevel = level
  },
  getLevel: () => currentLevel,
}

let delegate: Logger = fallback

if (typeof window !== 'undefined') {
  void import('colorino')
    .then((module) => {
      module.colorino.setLevel(currentLevel)
      delegate = module.colorino
    })
    .catch(() => {
      // The colour logger could not load in this browser context; the
      // plain fallback stays in charge, which loses colour, not logs.
    })
}

export const logger: Logger = {
  log: (...args: unknown[]) => {
    delegate.log(...args)
  },
  info: (...args: unknown[]) => {
    delegate.info(...args)
  },
  warn: (...args: unknown[]) => {
    delegate.warn(...args)
  },
  error: (...args: unknown[]) => {
    delegate.error(...args)
  },
  debug: (...args: unknown[]) => {
    delegate.debug(...args)
  },
  trace: (...args: unknown[]) => {
    delegate.trace(...args)
  },
  setLevel: (level: LogLevel) => {
    currentLevel = level
    delegate.setLevel(level)
  },
  getLevel: () => delegate.getLevel(),
}
