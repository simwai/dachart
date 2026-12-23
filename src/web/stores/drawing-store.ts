// Drawing state (Pinia): the manual drawings of the active layout, across
// all of its panes, plus the drawing tool selection. Drawings are data
// (see shared/drawing.ts); every mutation is persisted back through the
// API with a debounce, mirroring the layout store, so a reload restores
// them from the server. The token is kept from load()/attachLayout() so
// the debounced save needs no parameters.

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { DrawingsResponse, SaveDrawingsRequest } from "../../shared/api-types.js";
import type { Drawing } from "../../shared/drawing.js";
import { getJson, putJson } from "../api/http-client";
import type { SaveState } from "./layout-store";

export type { SaveState };

/** The pointer tool: "cursor" selects and drags; the rest create drawings. */
export type DrawingTool = "cursor" | "trendline" | "ray" | "fib";

const SAVE_DEBOUNCE_MS = 700;

export const useDrawingStore = defineStore("drawing", () => {
  const _layoutId = ref<string | undefined>(undefined);
  const _drawings = ref<readonly Drawing[]>([]);
  const _tool = ref<DrawingTool>("cursor");
  const _magnet = ref(true);
  const _selectedId = ref<string | undefined>(undefined);
  const _saveState = ref<SaveState>("idle");
  const _error = ref<string | undefined>(undefined);

  let _token: string | undefined;
  let _saveTimer: ReturnType<typeof setTimeout> | undefined;

  const layoutId = computed(() => _layoutId.value);
  const drawings = computed(() => _drawings.value);
  const tool = computed(() => _tool.value);
  const magnet = computed(() => _magnet.value);
  const selectedId = computed(() => _selectedId.value);
  const saveState = computed(() => _saveState.value);
  const error = computed(() => _error.value);

  function _adopt(next: readonly Drawing[]): void {
    _drawings.value = next;
    // A selection that no longer exists is dropped, never left dangling.
    if (
      _selectedId.value !== undefined &&
      !next.some((drawing) => drawing.id === _selectedId.value)
    ) {
      _selectedId.value = undefined;
    }
  }

  /** Load the drawings of a saved layout and adopt them. */
  async function load(token: string, nextLayoutId: string): Promise<void> {
    _token = token;
    _layoutId.value = nextLayoutId;
    const result = await getJson<DrawingsResponse>(
      `/api/v1/layouts/${nextLayoutId}/drawings`,
      token,
    );
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    _adopt(result.value.drawings);
  }

  /**
   * Attach to a layout id, for the unsaved -> saved transition (and for
   * switching layouts): when the server set is empty but drawings were
   * already made in memory (against the not-yet-saved layout), the local
   * set is pushed up instead of being discarded; otherwise the server
   * set wins. Calling it again for the layout already attached is a no-op.
   */
  async function attachLayout(token: string, nextLayoutId: string): Promise<void> {
    if (_layoutId.value === nextLayoutId && _token === token) {
      return;
    }
    _token = token;
    // Set synchronously so a concurrent call for the same layout no-ops.
    _layoutId.value = nextLayoutId;
    const result = await getJson<DrawingsResponse>(
      `/api/v1/layouts/${nextLayoutId}/drawings`,
      token,
    );
    if (!result.ok) {
      _error.value = result.error.message;
      return;
    }
    if (result.value.drawings.length === 0 && _drawings.value.length > 0) {
      _scheduleSave();
      return;
    }
    _adopt(result.value.drawings);
  }

  function addDrawing(drawing: Drawing): void {
    _drawings.value = [..._drawings.value, drawing];
    // The new drawing becomes the selection, so its handles show at once.
    _selectedId.value = drawing.id;
    _scheduleSave();
  }

  function updateDrawing(drawing: Drawing): void {
    _drawings.value = _drawings.value.map((entry) => (entry.id === drawing.id ? drawing : entry));
    _scheduleSave();
  }

  function removeDrawing(id: string): void {
    _drawings.value = _drawings.value.filter((entry) => entry.id !== id);
    if (_selectedId.value === id) {
      _selectedId.value = undefined;
    }
    _scheduleSave();
  }

  function removeSelected(): void {
    if (_selectedId.value !== undefined) {
      removeDrawing(_selectedId.value);
    }
  }

  function select(id: string | undefined): void {
    _selectedId.value = id;
  }

  function setTool(next: DrawingTool): void {
    _tool.value = next;
  }

  function toggleMagnet(): void {
    _magnet.value = !_magnet.value;
  }

  /** The drawings of one pane of the layout, in creation order. */
  function drawingsForPane(index: number): readonly Drawing[] {
    return _drawings.value.filter((drawing) => drawing.paneIndex === index);
  }

  function _scheduleSave(): void {
    if (_layoutId.value === undefined) {
      return;
    }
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
    const targetId = _layoutId.value;
    if (token === undefined || targetId === undefined) {
      return;
    }
    const body: SaveDrawingsRequest = { drawings: _drawings.value };
    const result = await putJson<DrawingsResponse>(
      `/api/v1/layouts/${targetId}/drawings`,
      body,
      token,
    );
    if (!result.ok) {
      _saveState.value = "error";
      _error.value = result.error.message;
      return;
    }
    // The response echoes the set just sent; local state is the newer
    // truth (edits may have landed during the flight), so it is not adopted.
    _saveState.value = "saved";
  }

  return {
    layoutId,
    drawings,
    tool,
    magnet,
    selectedId,
    saveState,
    error,
    load,
    attachLayout,
    addDrawing,
    updateDrawing,
    removeDrawing,
    removeSelected,
    select,
    setTool,
    toggleMagnet,
    drawingsForPane,
  };
});
