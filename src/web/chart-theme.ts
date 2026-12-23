// Lightweight Charts takes JS values, not CSS, so these duplicate the
// CSS-variable tokens in styles.css -- keep the two in step when the
// palette changes.

export const CHART_THEME = {
  background: "#121316",
  text: "#8f8c96",
  grid: "#1e1f24",
  crosshair: "#9a8ac6",
  up: "#5ca89d",
  down: "#c58b93",
} as const
