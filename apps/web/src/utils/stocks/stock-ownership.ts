import { formatDate, formatNumber } from '../../i18n'

// Display formatting for the ownership sections. Every string comes
// from here so the insider list and the holder rows read the same in
// both sections, and a value the source did not carry stays undefined
// so the component dashes it instead of printing a fabricated zero.

export function formatOwnershipDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) {
    return isoDate
  }
  return formatDate(new Date(Date.UTC(year, month - 1, day)), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatShareCount(value: number | null): string | undefined {
  return value === null
    ? undefined
    : formatNumber(value, { notation: 'compact', maximumFractionDigits: 2 })
}

export function formatFullShareCount(value: number | null): string | undefined {
  return value === null ? undefined : formatNumber(value, { maximumFractionDigits: 0 })
}

export function formatMoneyAmount(value: number | null): string | undefined {
  return value === null
    ? undefined
    : formatNumber(value, { notation: 'compact', maximumFractionDigits: 2 })
}

export function formatStake(value: number | null): string | undefined {
  return value === null
    ? undefined
    : formatNumber(value, {
        style: 'percent',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
}

/** A holder's position change: signed, because direction is the point of the column. */
export function formatPositionChange(value: number | null): string | undefined {
  if (value === null) {
    return undefined
  }
  const formatted = formatNumber(value, {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return value > 0 ? `+${formatted}` : formatted
}

/** The net share balance of the insider summary: signed, grouped, never compacted away. */
export function formatNetShares(value: number): string {
  const formatted = formatNumber(Math.abs(value), { maximumFractionDigits: 0 })
  if (value > 0) {
    return `+${formatted}`
  }
  if (value < 0) {
    return `−${formatted}`
  }
  return formatted
}
