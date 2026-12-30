export interface PineMetaView {
  readonly kind: "study" | "indicator" | "strategy" | "library"
  readonly title: string
  readonly overlay: boolean
}
