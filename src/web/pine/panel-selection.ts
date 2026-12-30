/** What the panel remembers per layout: the open section and the
 * strategy picked inside the tester section. */
export interface PanelSelection {
  readonly sectionKey: string | undefined
  readonly strategyKey: string | undefined
}
