// Manual drawings render shell: the user's own drawings (trendlines,
// rays, fib retracements), projected to pixel items by the pure builder
// in shared/drawing.ts and drawn here as a Lightweight Charts series
// primitive -- the same thin-shell structure as ScriptGraphicsPrimitive.
// All placement, culling and label level-of-detail lives in the shared
// builder; this file only paints the items it is given.

import type {
  IChartApiBase,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";

import type { DrawingRenderItem } from "../../shared/drawing.js";

/** The plain store the primitive reads; the chart component writes it. */
export interface ManualDrawingStore {
  items: readonly DrawingRenderItem[];
}

/** Selected-segment underlay: a pale halo under the stronger stroke. */
const SELECTED_UNDERLAY_COLOR = "rgba(232, 230, 240, 0.55)";
/** Fib label colour: the chart's muted text tone. */
const FIB_LABEL_COLOR = "#8f8c96";
/** Anchor handle fill: the app accent (muted desaturated violet). */
const HANDLE_FILL_COLOR = "#9a8ac6";
const HANDLE_BORDER_COLOR = "#121316";
/** Handles are squares of this edge length, centred on the anchor. */
const HANDLE_SIZE_PX = 7;

interface PrimitiveOwner {
  readonly store: ManualDrawingStore;
  chart: IChartApiBase<Time> | undefined;
  series: ISeriesApi<"Candlestick"> | undefined;
  requestUpdate: (() => void) | undefined;
}

class ManualDrawingsRenderer {
  private readonly _owner: PrimitiveOwner;

  constructor(owner: PrimitiveOwner) {
    this._owner = owner;
  }

  draw(target: {
    useMediaCoordinateSpace: (
      callback: (scope: {
        context: CanvasRenderingContext2D;
        mediaSize: { width: number; height: number };
      }) => void,
    ) => void;
  }): void {
    const { chart, series, store } = this._owner;
    if (!chart || !series) {
      return;
    }
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      ctx.save();
      for (const item of store.items) {
        if (item.kind === "segment") {
          if (item.selected) {
            ctx.strokeStyle = SELECTED_UNDERLAY_COLOR;
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.moveTo(item.x1, item.y1);
            ctx.lineTo(item.x2, item.y2);
            ctx.stroke();
          }
          ctx.strokeStyle = item.color;
          ctx.lineWidth = item.selected ? 2.5 : 1.5;
          ctx.beginPath();
          ctx.moveTo(item.x1, item.y1);
          ctx.lineTo(item.x2, item.y2);
          ctx.stroke();
        } else if (item.kind === "fib-label") {
          ctx.font = "10px sans-serif";
          ctx.fillStyle = FIB_LABEL_COLOR;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(item.text, item.x + 4, item.y);
        } else {
          const half = HANDLE_SIZE_PX / 2;
          ctx.fillStyle = HANDLE_FILL_COLOR;
          ctx.fillRect(item.x - half, item.y - half, HANDLE_SIZE_PX, HANDLE_SIZE_PX);
          ctx.strokeStyle = HANDLE_BORDER_COLOR;
          ctx.lineWidth = 1;
          ctx.strokeRect(item.x - half, item.y - half, HANDLE_SIZE_PX, HANDLE_SIZE_PX);
        }
      }
      ctx.restore();
    });
  }
}

class ManualDrawingsPaneView {
  private readonly _renderer: ManualDrawingsRenderer;

  constructor(owner: PrimitiveOwner) {
    this._renderer = new ManualDrawingsRenderer(owner);
  }

  zOrder(): "top" {
    return "top";
  }

  renderer(): ManualDrawingsRenderer {
    return this._renderer;
  }
}

/** One manual-drawings primitive, drawn over the candles. */
export class ManualDrawingsPrimitive implements ISeriesPrimitive {
  private readonly _owner: PrimitiveOwner;
  private _paneView: ManualDrawingsPaneView | undefined;

  constructor(store: ManualDrawingStore) {
    this._owner = { store, chart: undefined, series: undefined, requestUpdate: undefined };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._owner.chart = param.chart;
    this._owner.series = param.series as ISeriesApi<"Candlestick">;
    this._owner.requestUpdate = param.requestUpdate;
    this._paneView = new ManualDrawingsPaneView(this._owner);
  }

  detached(): void {
    this._owner.chart = undefined;
    this._owner.series = undefined;
    this._owner.requestUpdate = undefined;
  }

  paneViews(): readonly ManualDrawingsPaneView[] {
    return this._paneView ? [this._paneView] : [];
  }

  updateAllViews(): void {
    // The renderer reads the store at draw time; nothing to precompute.
  }

  requestRedraw(): void {
    this._owner.requestUpdate?.();
  }
}
