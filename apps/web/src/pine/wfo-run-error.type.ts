import { type WfoSpaceAudit } from '@dachart/shared/wfo-space-audit.interface.js'

export type WfoRunError =
  | { readonly kind: 'too-short'; readonly spanMonths: number; readonly neededMonths: number }
  | { readonly kind: 'space-audit'; readonly audit: WfoSpaceAudit }
  | { readonly kind: 'probe-failed'; readonly message: string }
  | { readonly kind: 'cancelled' }
