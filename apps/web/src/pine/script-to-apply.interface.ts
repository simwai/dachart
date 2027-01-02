export interface ScriptToApply {
  readonly name: string
  readonly source: string
  /** The saved-library id, when the script is one of the user's own:
   * the applied instance keeps the link, like an editor run does. */
  readonly scriptId?: string | undefined
}
