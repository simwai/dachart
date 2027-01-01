import {
  paramSetRunViewSchema,
  paramSetViewSchema,
  paramSetsResponseSchema,
} from '@dachart/shared/api-types.js'
import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'
import { type ParamSetsResponse } from '@dachart/shared/param-sets-response.interface.js'
import { type RenameParamSetRequest } from '@dachart/shared/rename-param-set-request.js'
import { type SaveNamedParamSetRequest } from '@dachart/shared/save-named-param-set-request.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'

import { type Result } from 'super-result'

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
}
