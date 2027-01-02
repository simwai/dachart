import {
  communityBestViewSchema,
  paramSetRunViewSchema,
  paramSetViewSchema,
  paramSetsResponseSchema,
} from '@dachart/shared/api-types.js'
import { type CommunityBestView } from '@dachart/shared/community-best-view.interface.js'
import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'
import { type ParamSetsResponse } from '@dachart/shared/param-sets-response.interface.js'
import { type RenameParamSetRequest } from '@dachart/shared/rename-param-set-request.js'
import { type SaveNamedParamSetRequest } from '@dachart/shared/save-named-param-set-request.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'

import { type Result } from 'super-result'

import { type CommunityBestKey } from '../pine/community-best-key.interface.js'

import { deleteJson, getJson, patchJson, postJson } from './http-client.js'

/**
 * The account's parameter sets: the automatic winner history of
 * optimisation and walk-forward runs plus the named sets, keyed
 * by script. Session-only on the server side, so every call
 * carries the session's access token.
 */
export const paramSetsClient = {
  list(accessToken: string, scriptKey: string): Promise<Result<ParamSetsResponse, Error>> {
    return getJson(
      `/param-sets?scriptKey=${encodeURIComponent(scriptKey)}`,
      paramSetsResponseSchema,
      accessToken,
    )
  },
  recordRun(
    accessToken: string,
    request: SaveParamRunRequest,
  ): Promise<Result<ParamSetRunView, Error>> {
    return postJson('/param-sets/runs', request, paramSetRunViewSchema, accessToken)
  },
  createNamed(
    accessToken: string,
    request: SaveNamedParamSetRequest,
  ): Promise<Result<ParamSetView, Error>> {
    return postJson('/param-sets/sets', request, paramSetViewSchema, accessToken)
  },
  rename(
    accessToken: string,
    setId: string,
    request: RenameParamSetRequest,
  ): Promise<Result<ParamSetView, Error>> {
    return patchJson(`/param-sets/sets/${setId}`, request, paramSetViewSchema, accessToken)
  },
  remove(accessToken: string, setId: string): Promise<Result<void, Error>> {
    return deleteJson(`/param-sets/sets/${setId}`, accessToken)
  },
  /** The reigning Community Best champion for a key. The endpoint
   * is public — guests preload champions too — so no token rides
   * along; a key without a (live) champion answers 404, which the
   * caller reads as "no champion", never as an error state. */
  communityBest(key: CommunityBestKey): Promise<Result<CommunityBestView, Error>> {
    const query =
      `scriptKey=${encodeURIComponent(key.scriptKey)}` +
      `&exchange=${encodeURIComponent(key.exchange)}` +
      `&symbolId=${encodeURIComponent(key.symbolId)}` +
      `&timeframe=${encodeURIComponent(key.timeframe)}`
    return getJson(`/param-sets/community-best?${query}`, communityBestViewSchema)
  },
}
