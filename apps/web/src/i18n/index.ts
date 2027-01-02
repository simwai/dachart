// vue-i18n is the single localisation system for the web app. This
// module owns the active locale because the plugin must exist before
// any store or component mounts; the settings store mirrors the same
// localStorage key so the Settings sheet and this module never drift.
import { from } from 'super-result'
import { createI18n } from 'vue-i18n'

import accountDe from './locales/de/account'
import alertsDe from './locales/de/alerts'
import authDe from './locales/de/auth'
import chartDe from './locales/de/chart'
import commonDe from './locales/de/common'
import feedbackDe from './locales/de/feedback'
import fundamentalsDe from './locales/de/fundamentals'
import layoutDe from './locales/de/layout'
import dataSourcesDe from './locales/de/data-sources'
import mcpDe from './locales/de/mcp'
import paperDe from './locales/de/paper'
import pineDe from './locales/de/pine'
import resultsDe from './locales/de/results'
import shareDe from './locales/de/share'
import stockScoreDe from './locales/de/stock-score'
import testerDe from './locales/de/tester'
import toolsDe from './locales/de/tools'
import watchlistDe from './locales/de/watchlist'
import communityDe from './locales/de/community'
import accountEn from './locales/en/account'
import alertsEn from './locales/en/alerts'
import authEn from './locales/en/auth'
import chartEn from './locales/en/chart'
import commonEn from './locales/en/common'
import feedbackEn from './locales/en/feedback'
import fundamentalsEn from './locales/en/fundamentals'
import layoutEn from './locales/en/layout'
import dataSourcesEn from './locales/en/data-sources'
import mcpEn from './locales/en/mcp'
import paperEn from './locales/en/paper'
import pineEn from './locales/en/pine'
import resultsEn from './locales/en/results'
import shareEn from './locales/en/share'
import stockScoreEn from './locales/en/stock-score'
import testerEn from './locales/en/tester'
import toolsEn from './locales/en/tools'
import watchlistEn from './locales/en/watchlist'
import communityEn from './locales/en/community'
import accountEs from './locales/es/account'
import alertsEs from './locales/es/alerts'
import authEs from './locales/es/auth'
import chartEs from './locales/es/chart'
import commonEs from './locales/es/common'
import feedbackEs from './locales/es/feedback'
import fundamentalsEs from './locales/es/fundamentals'
import layoutEs from './locales/es/layout'
import dataSourcesEs from './locales/es/data-sources'
import mcpEs from './locales/es/mcp'
import paperEs from './locales/es/paper'
import pineEs from './locales/es/pine'
import resultsEs from './locales/es/results'
import shareEs from './locales/es/share'
import stockScoreEs from './locales/es/stock-score'
import testerEs from './locales/es/tester'
import toolsEs from './locales/es/tools'
import watchlistEs from './locales/es/watchlist'
import communityEs from './locales/es/community'
import accountHi from './locales/hi/account'
import alertsHi from './locales/hi/alerts'
import authHi from './locales/hi/auth'
import chartHi from './locales/hi/chart'
import commonHi from './locales/hi/common'
import feedbackHi from './locales/hi/feedback'
import fundamentalsHi from './locales/hi/fundamentals'
import layoutHi from './locales/hi/layout'
import dataSourcesHi from './locales/hi/data-sources'
import mcpHi from './locales/hi/mcp'
import paperHi from './locales/hi/paper'
import pineHi from './locales/hi/pine'
import resultsHi from './locales/hi/results'
import shareHi from './locales/hi/share'
import stockScoreHi from './locales/hi/stock-score'
import testerHi from './locales/hi/tester'
import toolsHi from './locales/hi/tools'
import watchlistHi from './locales/hi/watchlist'
import communityHi from './locales/hi/community'

export const SUPPORTED_LOCALES = ['en', 'de', 'es', 'hi'] as const
export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

export const LANGUAGE_STORAGE_KEY = 'dachart.settings.language'

export function isAppLocale(value: unknown): value is AppLocale {
  return value === 'en' || value === 'de' || value === 'es' || value === 'hi'
}

// A stored choice wins; otherwise the browser language decides among
// the locales the app ships, with English as the fallback.
export function detectInitialLocale(): AppLocale {
  if (typeof window !== 'undefined') {
    const stored = from(() => window.localStorage.getItem(LANGUAGE_STORAGE_KEY))
    if (stored.ok && isAppLocale(stored.value)) {
      return stored.value
    }
    const browser = window.navigator.language.toLowerCase()
    if (browser === 'de' || browser.startsWith('de-')) {
      return 'de'
    }
    if (browser === 'es' || browser.startsWith('es-')) {
      return 'es'
    }
    if (browser === 'hi' || browser.startsWith('hi-')) {
      return 'hi'
    }
  }
  return 'en'
}

export const i18n = createI18n({
  legacy: false,
  locale: detectInitialLocale(),
  fallbackLocale: 'en',
  messages: {
    en: {
      account: accountEn,
      alerts: alertsEn,
      auth: authEn,
      chart: chartEn,
      common: commonEn,
      feedback: feedbackEn,
      fundamentals: fundamentalsEn,
      layout: layoutEn,
      mcp: mcpEn,
      dataSources: dataSourcesEn,
      paper: paperEn,
      pine: pineEn,
      results: resultsEn,
      share: shareEn,
      stockScore: stockScoreEn,
      tester: testerEn,
      tools: toolsEn,
      watchlist: watchlistEn,
      community: communityEn,
    },
    de: {
      account: accountDe,
      alerts: alertsDe,
      auth: authDe,
      chart: chartDe,
      common: commonDe,
      feedback: feedbackDe,
      fundamentals: fundamentalsDe,
      layout: layoutDe,
      mcp: mcpDe,
      dataSources: dataSourcesDe,
      paper: paperDe,
      pine: pineDe,
      results: resultsDe,
      share: shareDe,
      stockScore: stockScoreDe,
      tester: testerDe,
      tools: toolsDe,
      watchlist: watchlistDe,
      community: communityDe,
    },
    es: {
      account: accountEs,
      alerts: alertsEs,
      auth: authEs,
      chart: chartEs,
      common: commonEs,
      feedback: feedbackEs,
      fundamentals: fundamentalsEs,
      layout: layoutEs,
      mcp: mcpEs,
      dataSources: dataSourcesEs,
      paper: paperEs,
      pine: pineEs,
      results: resultsEs,
      share: shareEs,
      stockScore: stockScoreEs,
      tester: testerEs,
      tools: toolsEs,
      watchlist: watchlistEs,
      community: communityEs,
    },
    hi: {
      account: accountHi,
      alerts: alertsHi,
      auth: authHi,
      chart: chartHi,
      common: commonHi,
      feedback: feedbackHi,
      fundamentals: fundamentalsHi,
      layout: layoutHi,
      mcp: mcpHi,
      dataSources: dataSourcesHi,
      paper: paperHi,
      pine: pineHi,
      results: resultsHi,
      share: shareHi,
      stockScore: stockScoreHi,
      tester: testerHi,
      tools: toolsHi,
      watchlist: watchlistHi,
      community: communityHi,
    },
  },
})

export function activeLocale(): AppLocale {
  return isAppLocale(i18n.global.locale.value) ? i18n.global.locale.value : 'en'
}

export function setActiveLocale(locale: AppLocale): void {
  i18n.global.locale.value = locale
  if (typeof window !== 'undefined') {
    void from(() => {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale)
    })
  }
}

// Numbers and dates follow the active locale; the BCP 47 tag is the
// one place the short app locale expands to a full Intl locale.
// English maps to en-GB because the chart axis formatting was built
// on it (e.g. "Sept" month names) before i18n existed.
const INTL_LOCALES: Record<AppLocale, string> = {
  en: 'en-GB',
  de: 'de-DE',
  es: 'es-ES',
  hi: 'hi-IN',
}

export function intlLocale(): string {
  return INTL_LOCALES[activeLocale()]
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return value.toLocaleString(intlLocale(), options)
}

export function formatDateTime(date: Date, options?: Intl.DateTimeFormatOptions): string {
  return date.toLocaleString(intlLocale(), options)
}

export function formatDate(date: Date, options?: Intl.DateTimeFormatOptions): string {
  return date.toLocaleDateString(intlLocale(), options)
}

export function formatTime(date: Date, options?: Intl.DateTimeFormatOptions): string {
  return date.toLocaleTimeString(intlLocale(), options)
}
