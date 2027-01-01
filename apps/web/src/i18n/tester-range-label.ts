import { type TesterRangeLabelText } from '@dachart/shared/tester-range-label-text.interface.js'
import { type TesterRangeMessages } from '@dachart/shared/tester-range-messages.interface.js'
import { i18n, intlLocale } from './index'

// Builds the range label's text from the active locale at call time,
// so a language switch re-renders labels without a reload. The shared
// tester-range module receives the text by injection and never learns
// about vue-i18n.
export function testerRangeLabelText(tradeCount: number): TesterRangeLabelText {
  const monthYear = new Intl.DateTimeFormat(intlLocale(), {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return {
    all: i18n.global.t('results.range.all'),
    tradesLabel: i18n.global.t('results.range.trades', { count: tradeCount }, tradeCount),
    formatMonthYear: (ms: number) => monthYear.format(ms),
  }
}

// The invalid-range messages resolveTesterWindow reports, from the
// active locale at call time, injected the same way as the label text.
export function testerRangeMessages(): TesterRangeMessages {
  return {
    pickBothDates: i18n.global.t('tester.range.errors.pickBothDates'),
    unreadableDates: i18n.global.t('tester.range.errors.unreadableDates'),
    startAfterEnd: i18n.global.t('tester.range.errors.startAfterEnd'),
  }
}
