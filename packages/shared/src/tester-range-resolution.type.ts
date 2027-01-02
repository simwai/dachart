import { type TesterRangeWindow } from './tester-range-window.interface.js'

export type TesterRangeResolution =
  | { readonly status: 'ok'; readonly window: TesterRangeWindow }
  | { readonly status: 'invalid'; readonly message: string }
