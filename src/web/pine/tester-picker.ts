// The Strategy Tester's strategy picker: strategies already running
// on the chart come first (they are the ones the tester governed
// before the picker existed), the account's saved scripts follow.
// A saved script the user picked runs as a standalone tester entry
// under a key derived from its script id, so the pick can be told
// apart from a chart instance's entry at every step.

export interface TesterPickerOption {
  readonly key: string
  readonly name: string
}

export interface TesterPickerSavedOption extends TesterPickerOption {
  readonly scriptId: string
}

export interface TesterPickerModel {
  readonly chartOptions: readonly TesterPickerOption[]
  readonly savedOptions: readonly TesterPickerSavedOption[]
  /** A lone chart strategy needs no picker; anything more does. */
  readonly showPicker: boolean
}

const SAVED_KEY_PREFIX = "saved:"

export function savedTesterKey(scriptId: string): string {
  return `${SAVED_KEY_PREFIX}${scriptId}`
}

export function scriptIdFromTesterKey(key: string): string | undefined {
  return key.startsWith(SAVED_KEY_PREFIX) ? key.slice(SAVED_KEY_PREFIX.length) : undefined
}

export function buildTesterPicker(input: {
  readonly chartTesters: readonly TesterPickerOption[]
  readonly savedScripts: readonly { readonly id: string; readonly name: string }[]
  /** The standalone run currently shown, when one is active. */
  readonly standalone: TesterPickerOption | undefined
}): TesterPickerModel {
  const chartOptions = input.chartTesters.map((tester) => ({
    key: tester.key,
    name: tester.name,
  }))
  const savedOptions: TesterPickerSavedOption[] = []
  if (input.standalone !== undefined) {
    const scriptId = scriptIdFromTesterKey(input.standalone.key)
    if (scriptId !== undefined) {
      savedOptions.push({
        key: input.standalone.key,
        name: input.standalone.name,
        scriptId,
      })
    }
  }
  for (const script of input.savedScripts) {
    const key = savedTesterKey(script.id)
    if (savedOptions.some((option) => option.key === key)) {
      continue
    }
    savedOptions.push({ key, name: script.name, scriptId: script.id })
  }
  return {
    chartOptions,
    savedOptions,
    // Hidden only for the one case that needs no choice: a single
    // chart strategy and nothing saved. With no chart strategy at
    // all the picker is the only way into the tester, so even one
    // saved script shows it.
    showPicker:
      input.standalone !== undefined || savedOptions.length > 0 || chartOptions.length !== 1,
  }
}
