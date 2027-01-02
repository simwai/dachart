export type PinePoint =
  | { readonly value: number; readonly color?: string }
  | {
      readonly open: number
      readonly high: number
      readonly low: number
      readonly close: number
      readonly color?: string
    }
  | { readonly color: string }
  | null
