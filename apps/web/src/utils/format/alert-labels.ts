import { type AlertCondition } from '@dachart/shared/alert-condition.type.js'
import { type AlertView } from '@dachart/shared/alert-view.interface.js'
import { type ScriptAlertView } from '@dachart/shared/script-alert-view.interface.js'
import { formatNumber, i18n } from '../../i18n'

export function formatAlertLevel(level: number): string {
  return formatNumber(level, { maximumFractionDigits: 8 })
}

export function alertConditionLabel(condition: AlertCondition): string {
  return condition === 'crosses_above'
    ? i18n.global.t('alerts.condition.crossesAboveInline')
    : i18n.global.t('alerts.condition.crossesBelowInline')
}

// State is always a text label, never colour alone: a triggered alert
// and a paused one must stay distinguishable at a glance.
export function priceAlertStateLabel(alert: AlertView): string {
  if (alert.active) {
    return i18n.global.t('alerts.state.active')
  }
  return alert.lastTriggeredAt
    ? i18n.global.t('alerts.state.triggered')
    : i18n.global.t('alerts.state.paused')
}

export function scriptAlertStateLabel(alert: ScriptAlertView): string {
  return alert.active ? i18n.global.t('alerts.state.active') : i18n.global.t('alerts.state.paused')
}
