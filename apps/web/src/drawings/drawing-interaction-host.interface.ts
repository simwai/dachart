import { type Candle } from '@dachart/shared/candle.interface.js'
import { type Drawing } from '@dachart/shared/drawing.js'
import { type DrawingTool } from '../stores/drawing-tool.type'
import { type IChartApi, type ISeriesApi } from 'lightweight-charts'

export interface DrawingInteractionHost {
  chart(): IChartApi | undefined
  series(): ISeriesApi<'Candlestick'> | undefined
  container(): HTMLElement | undefined
  candles(): readonly Candle[]
  tool(): DrawingTool
  magnet(): boolean
  drawings(): readonly Drawing[]
  selectedId(): string | undefined
  paneIndex(): number
  emitAdd(drawing: Drawing): void
  emitUpdate(drawing: Drawing): void
  emitSelect(id: string | undefined): void
  emitDeleteSelected(): void
  emitRemove(id: string): void
  emitEraseStart(): void
  emitEraseEnd(): void
  emitToolChange(tool: DrawingTool): void
}
