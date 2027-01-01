// Built-in example layouts, offered in the layout loader next to the
// user's own layouts. Loading one fills the workspace only; it
// persists when the user edits and saves it, exactly like loading a
// sample script fills the editor draft. The study source is embedded
// verbatim (the layout format's ground truth), taken from the sample
// definition so the two surfaces cannot drift.

import { EMA_50_200_EXAMPLE } from '../../pine/sample-scripts'
import { type ExampleLayout } from './example-layout.interface'

export const EXAMPLE_LAYOUTS: readonly ExampleLayout[] = [
  {
    id: 'ema-50-200-btcusdc-4h',
    name: 'EMA 50/200 — BTCUSDC 4h',
    note: 'Example · BTCUSDC 4h',
    state: {
      panes: [
        {
          symbolId: 'BTCUSDC',
          source: 'bybit',
          timeframe: '4h',
          chartType: 'candles',
          studies: [
            {
              id: 'ema-50-200-example',
              name: EMA_50_200_EXAMPLE.name,
              source: EMA_50_200_EXAMPLE.source,
              overlay: true,
            },
          ],
        },
      ],
    },
  },
]
