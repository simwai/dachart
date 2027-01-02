import type { ComputedRef, Ref } from 'vue'

import { from } from 'super-result'

import type { PaneState } from '@dachart/shared/layout.js'

import brandMarkUrl from '../assets/dachart-mark.svg'

import {
  compositePaneCanvases,
  downloadCanvasPng,
  screenshotFilename,
} from '../utils/chart/chart-screenshot.js'

import { type BrandMarkOptions } from '../utils/chart/brand-mark-options.interface.js'

import { activeChartTheme } from '../utils/chart/chart-theme.js'

import { type ScreenshotChartHandle } from './screenshot-chart-handle.interface.js'

import { type PaneScreenshot } from './pane-screenshot.interface.js'

export function usePaneScreenshot(options: {
  pane: () => PaneState
  renderedStackKeys: ComputedRef<readonly string[]>
  mainChart: Ref<ScreenshotChartHandle | undefined>
  subCharts: ReadonlyMap<string, ScreenshotChartHandle>
}): PaneScreenshot {
  const pane = options.pane
  const renderedStackKeys = options.renderedStackKeys
  const mainChart = options.mainChart
  const subCharts = options.subCharts

  // A canvas cannot draw the pane's SVG brand element, so the export
  // paints a rasterised copy of the same mark; the image loads once and
  // every later export reuses it.
  let brandMarkImage: Promise<HTMLImageElement> | undefined

  function loadBrandMarkImage(): Promise<HTMLImageElement> {
    if (!brandMarkImage) {
      brandMarkImage = new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image()
        image.addEventListener('load', () => {
          resolve(image)
        })
        image.addEventListener('error', () => {
          reject(new Error('The DaChart brand mark could not be loaded.'))
        })
        image.src = brandMarkUrl
      })
    }
    return brandMarkImage
  }

  // The export walks the rendered stack in its on-screen order, so a
  // stack the user rearranged exports rearranged; a chart that has not
  // mounted yet (or was never admitted to the stack) contributes
  // nothing rather than failing the whole image.
  async function onScreenshot(): Promise<void> {
    const canvases: HTMLCanvasElement[] = []
    let mainIndex = -1
    for (const key of renderedStackKeys.value) {
      const canvas =
        key === 'main'
          ? mainChart.value?.screenshotCanvas()
          : subCharts.get(key)?.screenshotCanvas()
      if (canvas) {
        if (key === 'main') {
          mainIndex = canvases.length
        }
        canvases.push(canvas)
      }
    }
    let brand: BrandMarkOptions | undefined
    if (mainIndex >= 0) {
      const mark = await from(loadBrandMarkImage())
      if (mark.ok) {
        brand = {
          mainIndex,
          pixelRatio: window.devicePixelRatio || 1,
          textColor: activeChartTheme().text,
          markImage: mark.value,
        }
      }
    }
    const composite = compositePaneCanvases(canvases, activeChartTheme().background, brand)
    if (!composite) {
      return
    }
    await downloadCanvasPng(
      composite,
      screenshotFilename(pane().symbolId, pane().timeframe, new Date()),
    )
  }
  return { onScreenshot }
}
