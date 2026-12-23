// Breakpoints fire on the engine's own Pine-line anchors: every call site
// in the generated code is tagged `name@L<line>:C<col>`, and every `var`
// declaration carries its anchor as the var_def key, so wrapping ctx.call
// and ctx.var_def observes each anchored line as it executes. A line
// without an anchor (pure assignments, `for` headers, `if` lines) resolves
// to the assignment of its variable, observed through ctx.new_var; two
// lines assigning the same variable cannot be distinguished.
//
// One engine subtlety drives the in-var-def flag below: var_def
// re-registers a `var` series through new_var once per bar with its
// carried value. Those carry writes are not assignments and must not fire
// assignment breakpoints.
import { compile, compileScript, Context, letToVar, Session } from "openpinescript"
import type { CompileResult, Compiled } from "openpinescript"
import { from } from "super-result"

import {
  PINE_PROTOCOL_VERSION,
  type PineDebugHaltView,
  type PineDebugRequest,
  type PineDebugResult,
  type PineDebugVariableView,
  type PineErrorView,
  type PineInputValue,
} from "../../shared/pine.js"
import { exceptionError, toErrorView, toInputView } from "./pine-runner"

const GEN_PREFIX = "opsv2_"

/** Built-in series the engine seeds itself; never script variables. */
const BUILTIN_NAMES: ReadonlySet<string> = new Set([
  "open",
  "high",
  "low",
  "close",
  "volume",
  "time",
  "time_close",
  "bar_index",
  "hl2",
  "hlc3",
  "ohlc4",
  "dayofweek",
  "dayofmonth",
  "weekofyear",
  "month",
  "year",
  "hour",
  "minute",
  "second",
])

export type BreakpointLineKind = "call" | "assign" | "none"

const ANCHOR_PATTERN = /@L(\d+):C(\d+)/g

export function anchoredLines(js: string): ReadonlySet<number> {
  const lines = new Set<number>()
  for (const match of js.matchAll(ANCHOR_PATTERN)) {
    lines.add(Number(match[1]))
  }
  return lines
}

const TYPE_WORDS = "varip|var|float|int|bool|string|color|line|label|box|table|linefill|polyline"
const ASSIGN_PATTERN = new RegExp(
  `^(?:(?:${TYPE_WORDS})\\s+)?([A-Za-z_][A-Za-z0-9_]*)\\s*(:=|\\+=|-=|\\*=|\\/=|%=|=(?![=>]))`,
)
const TUPLE_PATTERN = /^\[([^\]]+)\]\s*=/

/**
 * Which variable each source line assigns, by line number (1-based).
 * Heuristic only -- it exists to resolve breakpoint lines that carry no
 * engine anchor to their variable's assignment event.
 */
export function assignedVariablesByLine(source: string): ReadonlyMap<number, readonly string[]> {
  const byLine = new Map<number, readonly string[]>()
  const lines = source.split("\n")
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] ?? ""
    // Strip a trailing comment (naive about `//` inside strings; the
    // worst case is a missed assignment on that one line).
    const commentAt = raw.indexOf("//")
    const text = (commentAt >= 0 ? raw.slice(0, commentAt) : raw).trim()
    if (text.length === 0) {
      continue
    }
    const tuple = TUPLE_PATTERN.exec(text)
    if (tuple) {
      const names = (tuple[1] ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter((part) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(part))
      if (names.length > 0) {
        byLine.set(index + 1, names)
      }
      continue
    }
    const assign = ASSIGN_PATTERN.exec(text)
    if (assign?.[1]) {
      byLine.set(index + 1, [assign[1]])
    }
  }
  return byLine
}

/**
 * Classify each breakpoint line: "call" when the generated code anchors
 * it (a call site or a `var` declaration -- hit with line precision),
 * "assign" when it only assigns a variable (hit at that variable's
 * assignment event), "none" when nothing observable happens there.
 */
export function breakpointLineKinds(
  source: string,
  js: string,
  breakpoints: readonly number[],
): ReadonlyMap<number, BreakpointLineKind> {
  const anchored = anchoredLines(js)
  const assignments = assignedVariablesByLine(source)
  const kinds = new Map<number, BreakpointLineKind>()
  for (const line of breakpoints) {
    if (anchored.has(line)) {
      kinds.set(line, "call")
    } else if (assignments.has(line)) {
      kinds.set(line, "assign")
    } else {
      kinds.set(line, "none")
    }
  }
  return kinds
}

export function displayVariableName(generatedName: string): string {
  const name = generatedName.startsWith(GEN_PREFIX)
    ? generatedName.slice(GEN_PREFIX.length)
    : generatedName
  // Function locals are scoped: `$fn_<fn>$opsv2_<local>` -> `<fn>.<local>`.
  const scoped = /^\$fn_([^$]+)\$opsv2_(.+)$/.exec(name)
  if (scoped) {
    return `${scoped[1]}.${scoped[2]}`
  }
  return name
}

function isInspectable(generatedName: string): boolean {
  const name = generatedName.startsWith(GEN_PREFIX)
    ? generatedName.slice(GEN_PREFIX.length)
    : generatedName
  if (BUILTIN_NAMES.has(name)) {
    return false
  }
  // Anonymous intermediate series carry generated `$` names; function
  // locals (`$fn_...`) are named variables and stay inspectable.
  return !name.startsWith("$") || name.startsWith("$fn_")
}

function serializeValue(value: unknown): number | string | boolean | null {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === "boolean" || typeof value === "string") {
    return value
  }
  if (typeof value === "object") {
    const primitive = (value as { valueOf(): unknown }).valueOf()
    if (primitive !== value) {
      return serializeValue(primitive)
    }
  }
  return String(value)
}

class HaltSignal extends Error {
  readonly halt: PineDebugHaltView

  constructor(halt: PineDebugHaltView) {
    super("debug halt")
    this.halt = halt
  }
}

function emptyDebugResult(
  compiled: Compiled,
  startedAt: number,
  errors: readonly PineErrorView[],
): PineDebugResult {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: compiled.meta
      ? { kind: compiled.meta.kind, title: compiled.meta.title, overlay: compiled.meta.overlay }
      : undefined,
    inputs: compiled.inputs.map(toInputView),
    errors,
    warnings: [],
    halt: null,
    completedBar: -1,
    elapsedMs: Date.now() - startedAt,
  }
}

/**
 * Run one debug action over the request's candles. Never throws for
 * script-level problems: compile and runtime failures come back as
 * error views, the way the normal runner reports them.
 */
export function debugPineScript(debugRequest: PineDebugRequest): PineDebugResult {
  const startedAt = Date.now()
  const request = debugRequest.run
  const candles = request.candles

  // Compile through the Session path first, so meta, inputs and error
  // reporting are identical to a normal run, before any low-level work.
  const session = new Session()
  session.setChart({ symbol: request.symbol, timeframe: request.timeframe })
  const compiledAttempt = from(() =>
    session.compile(request.source, { libraries: request.libraries ?? {} }),
  )
  if (!compiledAttempt.ok) {
    return {
      protocolVersion: PINE_PROTOCOL_VERSION,
      meta: undefined,
      inputs: [],
      errors: [exceptionError("parse", compiledAttempt.error)],
      warnings: [],
      halt: null,
      completedBar: -1,
      elapsedMs: Date.now() - startedAt,
    }
  }
  const compiled: Compiled = compiledAttempt.value
  if (compiled.errors.some((error) => error.severity === "error")) {
    return emptyDebugResult(compiled, startedAt, compiled.errors.map(toErrorView))
  }
  if (candles.length === 0) {
    return emptyDebugResult(compiled, startedAt, [])
  }

  const knownIds = new Set(compiled.inputs.map((input) => input.id))
  const overrides: Record<string, PineInputValue> = {}
  for (const [id, value] of Object.entries(request.inputs)) {
    if (knownIds.has(id)) {
      overrides[id] = value
    }
  }

  const lowAttempt = from(() => {
    const compiledLow = compileScript(request.source, {
      libraries: request.libraries ?? {},
      editorRules: true,
    })
    return { js: letToVar(compiledLow.js), profile: compiledLow.profile }
  })
  if (!lowAttempt.ok) {
    return emptyDebugResult(compiled, startedAt, [exceptionError("transpile", lowAttempt.error)])
  }
  const js: string = lowAttempt.value.js
  const profile: CompileResult["profile"] = lowAttempt.value.profile

  const kinds = breakpointLineKinds(request.source, js, debugRequest.breakpoints)
  const callLines = new Set<number>()
  const assignLineByGenName = new Map<string, number>()
  const assignments = assignedVariablesByLine(request.source)
  for (const line of debugRequest.breakpoints) {
    const kind = kinds.get(line)
    if (kind === "call") {
      callLines.add(line)
    } else if (kind === "assign") {
      for (const name of assignments.get(line) ?? []) {
        const genName = `${GEN_PREFIX}${name}`
        if (!assignLineByGenName.has(genName)) {
          assignLineByGenName.set(genName, line)
        }
      }
    }
  }
  const skipHits = debugRequest.skipHits ?? 0
  const fromBar = debugRequest.fromBar ?? 0
  const lastBar = candles.length - 1
  const limit =
    debugRequest.mode === "bar"
      ? Math.max(0, Math.min(debugRequest.targetBar ?? lastBar, lastBar))
      : lastBar
  /** In "bar" mode breakpoints arm on this bar only; -1 = every bar. */
  const armBar = debugRequest.mode === "bar" ? limit : -1

  // The low-level context, set up the way Session.runHistoryOnce sets
  // up its own (chart info, overrides, dataset extent, chart-ahead).
  const ctx = new Context(profile)
  ctx.resolution = request.timeframe
  ctx.provideSymbolInfo({ symbol: request.symbol })
  Object.assign(ctx.userInputs, overrides)
  const lastCandle = candles[candles.length - 1]
  if (lastCandle) {
    ctx.provideDatasetExtent(candles.length, lastCandle.time)
  }
  ctx.chartAhead = candles

  const order: string[] = []
  const seen = new Set<string>()
  const noteName = (genName: string): void => {
    if (!seen.has(genName)) {
      seen.add(genName)
      order.push(genName)
    }
  }

  // Continue-cursor counting: hits before `fromBar` are invisible;
  // hits from `fromBar` onward are counted, and the run halts on the
  // first counted hit beyond `skipHits`. `countedOnBar` tracks how
  // many counted hits the current bar has produced, which is what a
  // halt reports as its own cursor for the next continue.
  let countedHits = 0
  let countedBar = -1
  let countedOnBar = 0

  const snapshot = (line: number | null, midBar: boolean): PineDebugHaltView => {
    const bar = ctx.currentBarIndex
    const variables: PineDebugVariableView[] = []
    const emitted = new Set<string>()
    const pushVar = (genName: string): void => {
      if (emitted.has(genName) || !isInspectable(genName)) {
        return
      }
      emitted.add(genName)
      const series = ctx.vars.get(genName)
      if (!series) {
        return
      }
      variables.push({ name: displayVariableName(genName), value: serializeValue(series.get(0)) })
    }
    for (const genName of order) {
      pushVar(genName)
    }
    for (const genName of ctx.vars.keys()) {
      pushVar(genName)
    }
    const candle = candles[bar] ?? {
      time: 0,
      open: 0,
      high: 0,
      low: 0,
      close: 0,
      volume: 0,
    }
    return {
      bar,
      line,
      midBar,
      variables,
      candle,
      hitsOnBar: bar === countedBar ? countedOnBar : 0,
    }
  }

  /** True while a `var_def` call is on the stack (see header note). */
  let inVarDef = false

  const onHit = (line: number): void => {
    const bar = ctx.currentBarIndex
    if (armBar >= 0 && bar !== armBar) {
      return
    }
    if (bar < fromBar) {
      return
    }
    countedHits += 1
    if (bar !== countedBar) {
      countedBar = bar
      countedOnBar = 0
    }
    countedOnBar += 1
    if (countedHits > skipHits) {
      throw new HaltSignal(snapshot(line, true))
    }
  }

  // Instrumentation: the three choke points every generated statement
  // flows through. Wrappers preserve the originals' behaviour exactly;
  // the only addition is observation (and the halt throw).
  const origCall = ctx.call.bind(ctx)
  ctx.call = (id, fn, ...args) => {
    const match = ANCHOR_PATTERN.exec(id)
    ANCHOR_PATTERN.lastIndex = 0
    if (match && callLines.has(Number(match[1]))) {
      // Halt BEFORE the call runs: values as of the last executed statement.
      onHit(Number(match[1]))
    }
    return origCall(id, fn, ...args)
  }

  const origVarDef = ctx.var_def.bind(ctx)
  ctx.var_def = (name: string, key: string, initFn: () => unknown, ip?: boolean) => {
    noteName(name)
    inVarDef = true
    let result: ReturnType<typeof origVarDef>
    try {
      result = origVarDef(name, key, initFn, ip)
    } finally {
      inVarDef = false
    }
    const match = ANCHOR_PATTERN.exec(key)
    ANCHOR_PATTERN.lastIndex = 0
    if (match && callLines.has(Number(match[1]))) {
      onHit(Number(match[1]))
    }
    return result
  }

  const origNewVar = ctx.new_var.bind(ctx)
  ctx.new_var = (name: string, value: unknown) => {
    noteName(name)
    const result = origNewVar(name, value)
    const line = assignLineByGenName.get(name)
    if (line !== undefined && !inVarDef) {
      // Halt AFTER the assignment: the line has executed, its value
      // is the one just written.
      onHit(line)
    }
    return result
  }

  const origNewVars = ctx.new_vars.bind(ctx)
  ctx.new_vars = (names: string[], values: unknown) => {
    for (const name of names) {
      noteName(name)
    }
    return origNewVars(names, values)
  }

  const execAttempt = from(() => compile(js, ctx, Object.create(null)))
  if (!execAttempt.ok) {
    return emptyDebugResult(compiled, startedAt, [exceptionError("transpile", execAttempt.error)])
  }
  const exec: () => unknown = execAttempt.value

  let halt: PineDebugHaltView | null = null
  let completedBar = -1
  const errors: PineErrorView[] = []
  try {
    for (let bar = 0; bar <= limit; bar += 1) {
      const candle = candles[bar]
      if (!candle) {
        break
      }
      if (ctx.calcOnOrderFills) {
        ctx.runBarWithFills(
          candle.time,
          candle.open,
          candle.high,
          candle.low,
          candle.close,
          candle.volume,
          exec,
        )
      } else {
        ctx.setBar(candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume)
        exec()
      }
      completedBar = bar
      if (debugRequest.mode === "bar" && bar === limit) {
        // End-of-bar halt: the bar executed fully; inspect before the
        // bar is finalised, while `get(0)` still reads this bar.
        halt = snapshot(null, false)
        break
      }
      ctx.finalizeBar()
    }
  } catch (error) {
    if (error instanceof HaltSignal) {
      halt = error.halt
    } else {
      errors.push({
        ...exceptionError("runtime", error),
        bar: ctx.currentBarIndex,
      })
    }
  }

  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: compiled.meta
      ? { kind: compiled.meta.kind, title: compiled.meta.title, overlay: compiled.meta.overlay }
      : undefined,
    inputs: compiled.inputs.map(toInputView),
    errors,
    warnings: [],
    halt,
    completedBar,
    elapsedMs: Date.now() - startedAt,
  }
}
