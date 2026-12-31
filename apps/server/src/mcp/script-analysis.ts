// Compile-only script analysis for the MCP layout tools: what a script
// declares (its inputs, its overlay flag, its kind) without running it
// on market data. The shared runner (src/shared/pine-runner.ts) maps
// the same engine views for the browser; this module mirrors that
// mapping for its compile-only subset, and the two must agree on what
// an input is called and what value it carries.
import { Session, type InputView } from "openpinescript"

import { from } from "super-result"

import { z } from "zod"

import type { InputOverrideValue } from "@dachart/shared/results.js"
import { type DeclaredInputView } from "@dachart/shared/declared-input-view.js"

import { type ScriptAnalysisError } from "./script-analysis-error.js"

const inputValueSchema = z.union([z.number(), z.string(), z.boolean()])

function toInputValue(value: unknown): InputOverrideValue {
  const parsed = inputValueSchema.safeParse(value)
  return parsed.success ? parsed.data : ""
}

function toDeclaredInput(
  input: InputView,
  overrides: Readonly<Record<string, InputOverrideValue>>,
): DeclaredInputView {
  const options = (input.options ?? []).map(toInputValue).filter((value) => value !== "")
  const defaultValue = toInputValue(input.default)
  return {
    id: input.id,
    title: input.title,
    type: input.type,
    defaultValue,
    currentValue: overrides[input.id] ?? defaultValue,
    ...(input.minval !== undefined ? { minval: input.minval } : {}),
    ...(input.maxval !== undefined ? { maxval: input.maxval } : {}),
    ...(input.step !== undefined ? { step: input.step } : {}),
    ...(options.length > 0 ? { options } : {}),
    ...(input.tooltip !== undefined ? { tooltip: input.tooltip } : {}),
    ...(input.group !== undefined ? { group: input.group } : {}),
  }
}

/**
 * Compile `source` and report what it declares. `overrides` only shapes
 * the reported current values; nothing is executed. A source that
 * throws inside the engine comes back as a single analysis error, the
 * same way the web runner surfaces it as a parse failure.
 */
export function analyzeScript(
  source: string,
  overrides: Readonly<Record<string, InputOverrideValue>> = {},
): ScriptAnalysis {
  const session = new Session()
  session.setChart({ symbol: "BTCUSDT", timeframe: "60" })
  const compiledAttempt = from(() => session.compile(source, { libraries: {} }))
  if (!compiledAttempt.ok) {
    const error = compiledAttempt.error
    return {
      kind: undefined,
      title: undefined,
      overlay: undefined,
      inputs: [],
      errors: [
        {
          message: error instanceof Error ? error.message : "The Pine engine failed unexpectedly.",
        },
      ],
    }
  }
  const compiled = compiledAttempt.value
  return {
    kind: compiled.meta?.kind,
    title: compiled.meta?.title,
    overlay: compiled.meta?.overlay,
    inputs: compiled.inputs.map((input) => toDeclaredInput(input, overrides)),
    errors: compiled.errors
      .filter((error) => error.severity === "error")
      .map((error) => ({
        message: error.message,
        ...(error.line !== undefined ? { line: error.line } : {}),
      })),
  }
}

export interface ScriptAnalysis {
  /** Engine kind: "study" | "indicator" | "strategy" | "library"; undefined when unknown. */
  readonly kind: string | undefined
  readonly title: string | undefined
  /** The script's own overlay declaration; undefined when there is no meta. */
  readonly overlay: boolean | undefined
  readonly inputs: readonly DeclaredInputView[]
  /** Compile errors only (severity "error"); warnings are not the caller's problem here. */
  readonly errors: readonly ScriptAnalysisError[]
}
