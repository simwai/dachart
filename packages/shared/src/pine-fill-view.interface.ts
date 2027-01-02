export interface PineFillView {
  readonly plotId1: string
  readonly plotId2: string
  readonly color: string
  readonly title: string
  readonly colors?: readonly (string | null)[]
}
