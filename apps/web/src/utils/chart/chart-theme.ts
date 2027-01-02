import { type IChartApi, type ISeriesApi } from 'lightweight-charts'

import { DEFAULT_APP_THEME, type AppTheme } from '../../app-theme'

// Lightweight Charts takes JS values, not CSS, so these duplicate the
// CSS-variable tokens in styles.css -- keep the two in step when the
// palette changes. The token-completeness test (tests/app-theme.test.ts)
// pins the mirrored values against both styles.css token sets.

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

export const CHART_THEME_DARK: ChartTheme = {
  background: '#121316',
  text: '#8f8c96',
  grid: '#1e1f24',
  crosshair: '#9a8ac6',
  up: '#5ca89d',
  down: '#c58b93',
  areaTop: 'rgba(154, 138, 198, 0.28)',
  areaBottom: 'rgba(154, 138, 198, 0.02)',
}

export const CHART_THEME_LIGHT: ChartTheme = {
  background: '#eff1f5',
  text: '#6c6f85',
  grid: '#dde0e9',
  crosshair: '#7161a8',
  up: '#2e7d6e',
  down: '#a9505c',
  areaTop: 'rgba(113, 97, 168, 0.28)',
  areaBottom: 'rgba(113, 97, 168, 0.02)',
}

/** The dark palette under its historical name: the default anywhere
 *  a chart colour is needed before a theme is known. Reactive readers
 *  use chartThemeFor (components) or activeChartTheme (plain modules)
 *  instead. */
export const CHART_THEME: ChartTheme = CHART_THEME_DARK

export function chartThemeFor(theme: AppTheme): ChartTheme {
  return theme === 'light' ? CHART_THEME_LIGHT : CHART_THEME_DARK
}

// Plain modules that paint against the chart (label contrast, the
// pane screenshot composite) cannot read the settings store, so the
// store mirrors the active theme here whenever it changes -- the
// same values chartThemeFor returns, held for non-reactive readers.
let _activeChartTheme: ChartTheme = chartThemeFor(DEFAULT_APP_THEME)

export function setActiveChartTheme(theme: AppTheme): void {
  _activeChartTheme = chartThemeFor(theme)
}

export function activeChartTheme(): ChartTheme {
  return _activeChartTheme
}

/** Applies a theme's chrome colours to a live chart: layout, grid and
 *  crosshair. Series colours are the caller's own follow-up (candles
 *  via applyCandleSeriesTheme, area fills are baked into the series
 *  options, so an equity chart re-runs its apply instead). */
export function applyChartTheme(chart: IChartApi, theme: ChartTheme): void {
  chart.applyOptions({
    layout: {
      background: { color: theme.background },
      textColor: theme.text,
    },
    grid: {
      vertLines: { color: theme.grid },
      horzLines: { color: theme.grid },
    },
    crosshair: {
      vertLine: { color: theme.crosshair, labelBackgroundColor: theme.crosshair },
      horzLine: { color: theme.crosshair, labelBackgroundColor: theme.crosshair },
    },
  })
}

/** Applies a theme's candle colours to a live candlestick series. */
export function applyCandleSeriesTheme(series: ISeriesApi<'Candlestick'>, theme: ChartTheme): void {
  series.applyOptions({
    upColor: theme.up,
    downColor: theme.down,
    wickUpColor: theme.up,
    wickDownColor: theme.down,
  })
}
