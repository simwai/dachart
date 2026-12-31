import type {
  IChartApiBase,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'

import { placeTags } from './tag-collision.js'
import { type PlacedTag } from './placed-tag.js'

import { type AxisChipsStore } from './axis-chips-store.js'

import { type AxisChipDatum } from './axis-chip-datum.js'

export const CHIP_HEIGHT_PX = 16

export const CHIP_FONT_PX = 11

export const CHIP_INSET_PX = 1

const DARK_TEXT = '#131722'

const LIGHT_TEXT = '#ffffff'

/**
 * Place one pane's chips: each chip wants its centre on its value's
 * coordinate; the tag rule steps overlapping chips apart by whole
 * chip heights and drops one that finds no free slot inside the
 * pane rather than painting it over a neighbour.
 */
export function layoutAxisChips(centers: readonly number[], mediaHeight: number): PlacedTag[] {
  return placeTags(
    centers.map((center) => ({
      left: 0,
      top: center - CHIP_HEIGHT_PX / 2,
      width: 1,
      height: CHIP_HEIGHT_PX,
    })),
    mediaHeight,
  )
}

/** The readable text colour on a series-coloured chip. */
export function chipTextColor(background: string): string {
  const match = /^#([0-9a-fA-F]{6})/.exec(background)
  if (!match) {
    return LIGHT_TEXT
  }
  const packed = Number.parseInt(match[1] as string, 16)
  const r = (packed >> 16) & 0xff
  const g = (packed >> 8) & 0xff
  const b = packed & 0xff
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luminance > 0.6 ? DARK_TEXT : LIGHT_TEXT
}
