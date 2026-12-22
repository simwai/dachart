// Pine state (Pinia): the account's saved scripts, the editor draft, and
// the latest run. The worker client is imperative and lives outside
// reactivity (the market store's socket pattern); only its results enter
// the store. Data assembly for a run (which pane, which candles) is the
// editor component's job -- this store owns the run itself.

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { SaveScriptRequest, ScriptListResponse, ScriptView } from "../../shared/api-types.js";
import type {
  PineCandle,
  PineInputValue,
  PineInputView,
  PineRunRequest,
  PineRunResult,
} from "../../shared/pine.js";
import { deleteJson, getJson, postJson, putJson } from "../api/http-client";
import { PineClient } from "../pine/pine-client";

export type PineRunStatus = "idle" | "running" | "done" | "failed";

export const usePineStore = defineStore("pine", () => {
  const _scripts = ref<readonly ScriptView[]>([]);
  const _activeId = ref<number | undefined>(undefined);
  const _name = ref("Untitled script");
  const _source = ref("");
  /** The last saved snapshot; undefined while the draft was never saved. */
  const _savedSource = ref<string | undefined>(undefined);
  const _savedName = ref<string | undefined>(undefined);
  const _status = ref<PineRunStatus>("idle");
  const _result = ref<PineRunResult | undefined>(undefined);
  const _inputValues = ref<Readonly<Record<string, PineInputValue>>>({});
  const _error = ref<string | undefined>(undefined);
  /** Pane index the next run will target (follows the active pane). */
  const _targetPane = ref(-1);
  /** Pane index the current result belongs to; plots render only there. */
  const _resultPane = ref(-1);
  /** The candles the last run executed on (the pane renders against these). */
  const _runCandles = ref<readonly PineCandle[]>([]);

  const _client = new PineClient();

  const scripts = computed(() => _scripts.value);
  const activeId = computed(() => _activeId.value);
  const name = computed(() => _name.value);
  const source = computed(() => _source.value);
  const status = computed(() => _status.value);
  const result = computed(() => _result.value);
  const inputValues = computed(() => _inputValues.value);
  const error = computed(() => _error.value);
  const targetPane = computed(() => _targetPane.value);
  const resultPane = computed(() => _resultPane.value);
  const runCandles = computed(() => _runCandles.value);
  const dirty = computed(() =>
    _savedSource.value === undefined
      ? _source.value.length > 0
      : _source.value !== _savedSource.value || _name.value !== _savedName.value,
  );
  const inputs = computed<readonly PineInputView[]>(() => _result.value?.inputs ?? []);

  async function load(token: string): Promise<void> {
    const result = await getJson<ScriptListResponse>("/api/scripts", token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _scripts.value = result.value.scripts;
  }

  function selectScript(id: number): void {
    const script = _scripts.value.find((entry) => entry.id === id);
    if (!script) {
      return;
    }
    _activeId.value = script.id;
    _name.value = script.name;
    _source.value = script.source;
    _savedName.value = script.name;
    _savedSource.value = script.source;
    _resetRun();
  }

  /** Start a fresh, unsaved draft. */
  function newDraft(source = "", name = "Untitled script"): void {
    _activeId.value = undefined;
    _name.value = name;
    _source.value = source;
    _savedName.value = undefined;
    _savedSource.value = undefined;
    _resetRun();
  }

  function setName(name: string): void {
    _name.value = name;
  }

  function setSource(source: string): void {
    _source.value = source;
  }

  async function save(token: string): Promise<void> {
    const body: SaveScriptRequest = { name: _name.value, source: _source.value };
    const result =
      _activeId.value === undefined
        ? await postJson<ScriptView>("/api/scripts", body, token)
        : await putJson<ScriptView>(`/api/scripts/${_activeId.value}`, body, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _error.value = undefined;
    _activeId.value = result.value.id;
    _savedName.value = result.value.name;
    _savedSource.value = result.value.source;
    await load(token);
  }

  async function remove(token: string): Promise<void> {
    if (_activeId.value === undefined) {
      return;
    }
    const result = await deleteJson(`/api/scripts/${_activeId.value}`, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _error.value = undefined;
    newDraft();
    await load(token);
  }

  function setInputValue(id: string, value: PineInputValue): void {
    _inputValues.value = { ..._inputValues.value, [id]: value };
  }

  function setTargetPane(index: number): void {
    _targetPane.value = index;
  }

  /** Record which pane a run is executing on; its result renders there. */
  function markRunPane(index: number): void {
    _resultPane.value = index;
  }

  /**
   * Build the override set for a run: only values the user actually
   * changed, and never `source` inputs -- engine 0.2.2 has no host
   * override for them (a numeric override constant-folds the series, a
   * string nulls it; the scripted default is the only correct value).
   */
  function overridesFor(resultInputs: readonly PineInputView[]): Record<string, PineInputValue> {
    const overrides: Record<string, PineInputValue> = {};
    for (const input of resultInputs) {
      if (input.type === "source") {
        continue;
      }
      const value = _inputValues.value[input.id];
      if (value !== undefined && value !== input.defaultValue) {
        overrides[input.id] = value;
      }
    }
    return overrides;
  }

  async function run(request: PineRunRequest): Promise<void> {
    _status.value = "running";
    _error.value = undefined;
    _runCandles.value = request.candles;
    const outcome = await _client.run(request);
    if (!outcome.ok) {
      _status.value = "failed";
      _error.value = outcome.error.message;
      return;
    }
    _result.value = outcome.value;
    _status.value = "done";
    // Seed the form with the run's current values (first run especially).
    const seeded: Record<string, PineInputValue> = {};
    for (const input of outcome.value.inputs) {
      seeded[input.id] = _inputValues.value[input.id] ?? input.currentValue;
    }
    _inputValues.value = seeded;
  }

  function _resetRun(): void {
    _status.value = "idle";
    _result.value = undefined;
    _inputValues.value = {};
    _error.value = undefined;
    _runCandles.value = [];
    _resultPane.value = -1;
  }

  return {
    scripts,
    activeId,
    name,
    source,
    status,
    result,
    inputValues,
    inputs,
    error,
    targetPane,
    resultPane,
    runCandles,
    dirty,
    load,
    selectScript,
    newDraft,
    setName,
    setSource,
    save,
    remove,
    setInputValue,
    setTargetPane,
    markRunPane,
    overridesFor,
    run,
  };
});
