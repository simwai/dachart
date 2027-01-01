import { type UserView } from './user-view.interface.js'

export interface AuthResponse {
  readonly accessToken: string
  readonly tokenType: 'Bearer'
  readonly expiresIn: number
  readonly user: UserView
}
