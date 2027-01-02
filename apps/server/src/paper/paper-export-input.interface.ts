import type { PaperFundingView, PaperInstanceView, PaperTradeView } from '@dachart/shared/paper.js'

/**
 * The per-instance CSV export (spec §7.3): the same builder shape as
 * the tester export — origin block, summary block, disclosure block,
 * then the trades table with the tester's columns plus the funding
 * column — so a paper export and a tester export of the same
 * strategy on the same range can be diffed side by side. The tester
 * export localises its labels through the web i18n; this twin is
 * produced by the paper service, which has no locale, so the labels
 * are the tester's English ones and the numbers are plain.
 */
export interface PaperExportInput {
  readonly instance: PaperInstanceView
  readonly effectiveProperties: ReadonlyArray<{
    readonly key: string
    readonly title: string
    readonly current: number | string | boolean
  }>
  readonly trades: readonly PaperTradeView[]
  readonly funding: readonly PaperFundingView[]
  readonly exportedAt: Date
}
