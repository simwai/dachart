// Layout state (Pinia): the saved layouts of the account and the one being
// edited. Every edit is persisted back through the API with a debounce, so
// a reload restores the layout from the server (never from localStorage).
// The token is kept from load() so the debounced save needs no parameters.

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { LayoutView, SaveLayoutRequest } from "../../shared/api-types.js";
import { STOCK_TIMEFRAME } from "../../shared/candle.js";
import {
  defaultLayoutState,
  MAX_PANES,
  type LayoutState,
  type PaneState,
} from "../../shared/layout.js";
import { deleteJson, getJson, postJson, putJson } from "../api/http-client";

export type SaveState = "idle" | "saving" | "saved" | "error";

const SAVE_DEBOUNCE_MS = 700;
const DEFAULT_PANE: PaneState = {
  symbolId: "BTCUSDT",
  source: "bybit",
  timeframe: "1m",
  chartType: "candles",
};

interface LayoutListBody {
  readonly layouts: readonly LayoutView[];
}

export const useLayoutStore = defineStore("layout", () => {
  const _layouts = ref<readonly LayoutView[]>([]);
  const _activeId = ref<number | undefined>(undefined);
  const _name = ref("Default");
  const _panes = ref<readonly PaneState[]>(defaultLayoutState().panes);
  const _saveState = ref<SaveState>("idle");
  const _error = ref<string | undefined>(undefined);

  let _token: string | undefined;
  let _saveTimer: ReturnType<typeof setTimeout> | undefined;

  const layouts = computed(() => _layouts.value);
  const activeId = computed(() => _activeId.value);
  const name = computed(() => _name.value);
  const panes = computed(() => _panes.value);
  const saveState = computed(() => _saveState.value);
  const error = computed(() => _error.value);

  function _activate(view: LayoutView): void {
    _activeId.value = view.id;
    _name.value = view.name;
    _panes.value = view.state.panes;
  }

  function _seedDefault(): void {
    _activeId.value = undefined;
    _name.value = "Default";
    _panes.value = defaultLayoutState().panes;
  }

  /** Load the account's layouts; the most recently updated one becomes active. */
  async function load(token: string): Promise<void> {
    _token = token;
    const result = await getJson<LayoutListBody>("/api/layouts", token);
    if (!result.ok) {
      _error.value = result.error.message;
      _seedDefault();
      return;
    }
    _layouts.value = result.value.layouts;
    const first = result.value.layouts[0];
    if (first) {
      _activate(first);
    } else {
      // A new account starts on the default layout; the first edit saves it.
      _seedDefault();
    }
  }

  function activate(id: number): void {
    const view = _layouts.value.find((entry) => entry.id === id);
    if (view) {
      _activate(view);
      _saveState.value = "idle";
    }
  }

  /** Start a fresh layout (default panes) under a generated unique name. */
  function startNew(): void {
    const taken = new Set(_layouts.value.map((entry) => entry.name));
    let candidate = "New layout";
    let counter = 2;
    while (taken.has(candidate)) {
      candidate = `New layout ${counter}`;
      counter += 1;
    }
    _activeId.value = undefined;
    _name.value = candidate;
    _panes.value = defaultLayoutState().panes;
    _scheduleSave();
  }

  async function removeActive(): Promise<void> {
    const token = _token;
    const id = _activeId.value;
    if (token === undefined || id === undefined) {
      return;
    }
    const result = await deleteJson(`/api/layouts/${id}`, token);
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _layouts.value = _layouts.value.filter((entry) => entry.id !== id);
    const first = _layouts.value[0];
    if (first) {
      _activate(first);
    } else {
      _seedDefault();
    }
  }

  function rename(nextName: string): void {
    _name.value = nextName;
    _scheduleSave();
  }

  function updatePane(index: number, patch: Partial<PaneState>): void {
    const current = _panes.value[index];
    if (!current) {
      return;
    }
    const merged: PaneState = { ...current, ...patch };
    // A stock pane has exactly one timeframe; keep the pair consistent.
    const consistent: PaneState =
      merged.source === "yahoo" ? { ...merged, timeframe: STOCK_TIMEFRAME } : merged;
    const next = [..._panes.value];
    next[index] = consistent;
    _panes.value = next;
    _scheduleSave();
  }

  function setPaneCount(count: number): void {
    const target = Math.max(1, Math.min(MAX_PANES, count));
    if (target === _panes.value.length) {
      return;
    }
    if (target < _panes.value.length) {
      _panes.value = _panes.value.slice(0, target);
    } else {
      const next = [..._panes.value];
      while (next.length < target) {
        next.push({ ...DEFAULT_PANE });
      }
      _panes.value = next;
    }
    _scheduleSave();
  }

  function removePane(index: number): void {
    if (_panes.value.length <= 1) {
      return;
    }
    _panes.value = _panes.value.filter((_, i) => i !== index);
    _scheduleSave();
  }

  function _scheduleSave(): void {
    _saveState.value = "saving";
    if (_saveTimer) {
      clearTimeout(_saveTimer);
    }
    _saveTimer = setTimeout(() => {
      void _save();
    }, SAVE_DEBOUNCE_MS);
  }

  async function _save(): Promise<void> {
    const token = _token;
    if (token === undefined) {
      return;
    }
    const state: LayoutState = { panes: _panes.value };
    const body: SaveLayoutRequest = { name: _name.value, state };
    const result =
      _activeId.value === undefined
        ? await postJson<LayoutView>("/api/layouts", body, token)
        : await putJson<LayoutView>(`/api/layouts/${_activeId.value}`, body, token);
    if (!result.ok) {
      _saveState.value = "error";
      _error.value = result.error.message;
      return;
    }
    _activeId.value = result.value.id;
    _layouts.value = [
      result.value,
      ..._layouts.value.filter((entry) => entry.id !== result.value.id),
    ];
    _saveState.value = "saved";
  }

  return {
    layouts,
    activeId,
    name,
    panes,
    saveState,
    error,
    load,
    activate,
    startNew,
    removeActive,
    rename,
    updatePane,
    setPaneCount,
    removePane,
  };
});
