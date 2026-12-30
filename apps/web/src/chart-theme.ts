// Lightweight Charts takes JS values, not CSS, so these duplicate the
// CSS-variable tokens in styles.css -- keep the two in step when the
// palette changes.

/** The --font-body stack from styles.css, for canvas text (chart
 *  drawings, Pine labels, screenshots) where CSS variables cannot go. */
export const FONT_FAMILY_BODY = '"Inter", "Onest", "Roboto", system-ui, sans-serif'

/** The --font-mono stack from styles.css: chart axis text and price
 *  tags are tabular numbers, so Lightweight Charts renders them in
 *  the mono family. */
export const CHART_FONT_FAMILY = '"Consolas", "Cascadia Code", "Fira Code", monospace'

/** The --text-label token (12px): the chart axis text size, stated
 *  explicitly so it no longer rides on the library default. */
export const CHART_FONT_SIZE_PX = 12

export const CHART_THEME = {
  background: "#121316",
  text: "#8f8c96",
  grid: "#1e1f24",
  crosshair: "#9a8ac6",
  up: "#5ca89d",
  down: "#c58b93",
} as const
