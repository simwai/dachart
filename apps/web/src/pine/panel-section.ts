export interface PanelSection {
  readonly key: string
  readonly kind: "tester" | "tables"
  /**
   * Tab caption: the view's fixed name. A script's own name heads
   * its section instead — as a tab caption it sat beside the tester
   * tab reading as a second strategy title.
   */
  readonly label: string
}
