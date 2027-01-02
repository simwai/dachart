export interface LineChartSeries {
  readonly name: string
  readonly color?: string | undefined
  readonly points: ReadonlyArray<{ readonly timeMs: number; readonly value: number | null }>
}
