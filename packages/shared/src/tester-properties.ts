import { z } from 'zod'

import { type PineInputValue } from './pine-input-value.type.js'
import { type PinePropertyView } from './pine-property-view.interface.js'
import { type TesterPropertyError } from './tester-property-error.type.js'

/**
 * The Strategy Tester's property overrides: the `strategy()`
 * declaration arguments a host may override per tester instance
 * (initial capital, order size, commission, slippage), persisted on
 * the layout instance beside the tester range. An absent key keeps
 * the script's declared value, so an empty override set reproduces
 * the un-properties run bit for bit.
 */
export const TESTER_PROPERTY_KEYS = [
  'initial_capital',
  'default_qty_type',
  'default_qty_value',
  'pyramiding',
  'commission_type',
  'commission_value',
  'slippage',
  'risk_free_rate',
] as const

export type TesterPropertyKey = (typeof TESTER_PROPERTY_KEYS)[number]

export const QTY_TYPE_OPTIONS = [
  'strategy.fixed',
  'strategy.cash',
  'strategy.percent_of_equity',
] as const

export const COMMISSION_TYPE_OPTIONS = [
  'commission.percent',
  'commission.cash_per_contract',
  'commission.cash_per_order',
] as const

// The bounds the dialog enforces per field. They live here, beside
// the schema, because the worker boundary re-checks the same numbers:
// a request that arrives with an out-of-bounds override is dropped,
// never handed to the engine.
export const TESTER_PROPERTY_BOUNDS = {
  initial_capital: { max: 1e12 },
  default_qty_value: { max: 1e12, percentMax: 1000 },
  pyramiding: { max: 1000 },
  commission_value: { max: 1e12, percentMax: 100 },
  slippage: { max: 10_000 },
  risk_free_rate: { max: 100 },
} as const

const qtyTypeSchema = z.enum(QTY_TYPE_OPTIONS)
const commissionTypeSchema = z.enum(COMMISSION_TYPE_OPTIONS)

export const testerPropertiesSchema = z.object({
  initial_capital: z
    .number()
    .finite()
    .positive()
    .max(TESTER_PROPERTY_BOUNDS.initial_capital.max)
    .optional(),
  default_qty_type: qtyTypeSchema.optional(),
  default_qty_value: z
    .number()
    .finite()
    .positive()
    .max(TESTER_PROPERTY_BOUNDS.default_qty_value.max)
    .optional(),
  pyramiding: z.number().int().min(0).max(TESTER_PROPERTY_BOUNDS.pyramiding.max).optional(),
  commission_type: commissionTypeSchema.optional(),
  commission_value: z
    .number()
    .finite()
    .min(0)
    .max(TESTER_PROPERTY_BOUNDS.commission_value.max)
    .optional(),
  slippage: z.number().int().min(0).max(TESTER_PROPERTY_BOUNDS.slippage.max).optional(),
  risk_free_rate: z
    .number()
    .finite()
    .min(0)
    .max(TESTER_PROPERTY_BOUNDS.risk_free_rate.max)
    .optional(),
})

export type TesterProperties = Readonly<z.infer<typeof testerPropertiesSchema>>

/** The overrides as a plain request record, undefined entries dropped. */
export function toPropertyOverrideRecord(
  properties: TesterProperties,
): Record<string, PineInputValue> {
  const record: Record<string, PineInputValue> = {}
  for (const [key, value] of Object.entries(properties)) {
    if (value !== undefined) {
      record[key] = value
    }
  }
  return record
}

export function isTesterPropertyKey(key: string): key is TesterPropertyKey {
  return (TESTER_PROPERTY_KEYS as readonly string[]).includes(key)
}

/**
 * The one-field check the properties dialog runs while editing. The
 * percent caps depend on the sibling type field, so the caller hands
 * the whole draft in; every other bound is the field's own.
 */
export function validatePropertyValue(
  key: TesterPropertyKey,
  value: PineInputValue,
  draft: TesterProperties,
): TesterPropertyError | undefined {
  if (key === 'default_qty_type' || key === 'commission_type') {
    const options: readonly string[] =
      key === 'default_qty_type' ? QTY_TYPE_OPTIONS : COMMISSION_TYPE_OPTIONS
    return typeof value === 'string' && options.includes(value) ? undefined : 'positive'
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return key === 'initial_capital' || key === 'default_qty_value' ? 'positive' : 'nonNegative'
  }
  switch (key) {
    case 'initial_capital':
      if (value <= 0) return 'positive'
      return value > TESTER_PROPERTY_BOUNDS.initial_capital.max ? 'tooLarge' : undefined
    case 'default_qty_value': {
      if (value <= 0) return 'positive'
      const max =
        draft.default_qty_type === 'strategy.percent_of_equity'
          ? TESTER_PROPERTY_BOUNDS.default_qty_value.percentMax
          : TESTER_PROPERTY_BOUNDS.default_qty_value.max
      return value > max ? 'tooLarge' : undefined
    }
    case 'pyramiding':
      if (!Number.isInteger(value)) return 'integer'
      if (value < 0) return 'nonNegative'
      return value > TESTER_PROPERTY_BOUNDS.pyramiding.max ? 'tooLarge' : undefined
    case 'commission_value': {
      if (value < 0) return 'nonNegative'
      const max =
        draft.commission_type === 'commission.percent'
          ? TESTER_PROPERTY_BOUNDS.commission_value.percentMax
          : TESTER_PROPERTY_BOUNDS.commission_value.max
      return value > max ? 'tooLarge' : undefined
    }
    case 'slippage':
      if (!Number.isInteger(value)) return 'integer'
      if (value < 0) return 'nonNegative'
      return value > TESTER_PROPERTY_BOUNDS.slippage.max ? 'tooLarge' : undefined
    case 'risk_free_rate':
      if (value < 0) return 'nonNegative'
      return value > TESTER_PROPERTY_BOUNDS.risk_free_rate.max ? 'tooLarge' : undefined
  }
}

/**
 * Reduce a request's overrides to what a run may actually use: keys
 * the compiled script exposes, with values that pass the schema. An
 * unknown key or an out-of-bounds value is dropped on its own, the
 * same discipline input overrides get, so one bad key cannot sink
 * the whole run or smuggle a value past the dialog's validation.
 */
export function filterPropertyOverrides(
  overrides: Readonly<Record<string, PineInputValue>> | undefined,
  views: readonly PinePropertyView[],
): TesterProperties {
  if (overrides === undefined) {
    return {}
  }
  const known = new Set(views.map((view) => view.key))
  const kept: Record<string, PineInputValue> = {}
  for (const [key, value] of Object.entries(overrides)) {
    if (!isTesterPropertyKey(key) || !known.has(key) || value === undefined) {
      continue
    }
    const parsed = testerPropertiesSchema.safeParse({ [key]: value })
    if (parsed.success) {
      kept[key] = value
    }
  }
  const whole = testerPropertiesSchema.safeParse(kept)
  return whole.success ? whole.data : {}
}

/**
 * The property rows of a run with the overrides folded in. The
 * engine's compiled views are a compile-time snapshot whose
 * `current` predates any override, so the runner recomputes the
 * effective current from the overrides it actually applied; the
 * declared value stays the script's own, which is what a reset
 * returns to.
 */
export function effectivePropertyViews(
  views: readonly PinePropertyView[],
  applied: TesterProperties,
): readonly PinePropertyView[] {
  return views.map((view) => {
    if (!isTesterPropertyKey(view.key)) {
      return view
    }
    const value = applied[view.key]
    return value === undefined ? view : { ...view, current: value }
  })
}

/**
 * The override set a dialog draft amounts to: only values that
 * differ from the script's declared ones. Applying a dialog the user
 * opened and closed without changing anything therefore stores
 * nothing and re-runs nothing new.
 */
export function propertyOverridesFromDraft(
  views: readonly PinePropertyView[],
  draft: Readonly<Record<string, PineInputValue>>,
): TesterProperties {
  const overrides: Record<string, PineInputValue> = {}
  for (const view of views) {
    if (!isTesterPropertyKey(view.key)) {
      continue
    }
    const value = draft[view.key]
    if (value !== undefined && value !== view.declared) {
      overrides[view.key] = value
    }
  }
  const whole = testerPropertiesSchema.safeParse(overrides)
  return whole.success ? whole.data : {}
}

export function propertyByKey(
  views: readonly PinePropertyView[],
  key: TesterPropertyKey,
): PinePropertyView | undefined {
  return views.find((view) => view.key === key)
}
