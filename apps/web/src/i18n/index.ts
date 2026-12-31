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

export const SUPPORTED_LOCALES = ['en', 'de'] as const
export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

export const LANGUAGE_STORAGE_KEY = 'dachart.settings.language'

export function isAppLocale(value: unknown): value is AppLocale {
  return value === 'en' || value === 'de'
}

// A stored choice wins; otherwise the browser language decides, with
// German the only non-English locale the app ships.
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
export function intlLocale(): string {
  return activeLocale() === 'de' ? 'de-DE' : 'en-GB'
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
