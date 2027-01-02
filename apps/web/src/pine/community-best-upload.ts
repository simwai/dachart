import { type CommunityBestView } from '@dachart/shared/community-best-view.interface.js'
import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'

import { type CommunityBestKey } from './community-best-key.interface.js'

/**
 * The Community Best step of a run upload: when a champion reigns
 * for the run's key, re-evaluate its inputs on this run's exact
 * window and carry the resulting window STERN as `championRescore`,
 * so the server can hold the title fight on one window instead of
 * comparing scores from different data. Every failure — no key on
 * the request, no champion, a failed fetch, a failed evaluation —
 * returns the request unchanged: the upload itself must never fail
 * because of the community step, and without a rescore the server
 * falls back to its window-compatibility rule.
 */
export async function withChampionRescore(
  request: SaveParamRunRequest,
  deps: {
    fetchChampion: (key: CommunityBestKey) => Promise<CommunityBestView | undefined>
    evaluate: (inputs: ParamSetInputs) => Promise<number | undefined>
  },
): Promise<SaveParamRunRequest> {
  if (
    request.exchange === undefined ||
    request.symbolId === undefined ||
    request.windowFirstBarMs === undefined ||
    request.windowLastBarMs === undefined
  ) {
    return request
  }
  const champion = await deps
    .fetchChampion({
      scriptKey: request.scriptKey,
      exchange: request.exchange,
      symbolId: request.symbolId,
      timeframe: request.timeframe,
    })
    .catch(() => undefined)
  if (champion === undefined) {
    return request
  }
  const rescore = await deps.evaluate(champion.inputs).catch(() => undefined)
  if (rescore === undefined || !Number.isFinite(rescore)) {
    return request
  }
  return { ...request, championRescore: rescore }
}
