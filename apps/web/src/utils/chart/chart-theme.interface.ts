/** One app theme's chart colours. background, text, crosshair, up and
 *  down mirror the styles.css tokens of the same theme (surface,
 *  muted, accent, long, short); grid sits between surface and border;
 *  the area pair is the accent as the equity curve's fill gradient. */
export interface ChartTheme {
  readonly background: string
  readonly text: string
  readonly grid: string
  readonly crosshair: string
  readonly up: string
  readonly down: string
  readonly areaTop: string
  readonly areaBottom: string
}
