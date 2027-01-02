import { userViewSchema } from '@dachart/shared/api-types.js'
import { type UpdateAccountSettingsRequest } from '@dachart/shared/update-account-settings-request.js'
import { type UserView } from '@dachart/shared/user-view.interface.js'

import { type Result } from 'super-result'

import { getJson, patchJson } from './http-client.js'

/**
 * The account's own settings surface: reading and changing the
 * signed-in account through /auth/me. v1 carries one setting, the
 * Community Best opt-out (see update-account-settings-request).
 */
export const accountClient = {
  me(accessToken: string): Promise<Result<UserView, Error>> {
    return getJson('/auth/me', userViewSchema, accessToken)
  },
  updateSettings(
    accessToken: string,
    request: UpdateAccountSettingsRequest,
  ): Promise<Result<UserView, Error>> {
    return patchJson('/auth/me', request, userViewSchema, accessToken)
  },
}
