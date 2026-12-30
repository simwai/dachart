export interface UserView {
  readonly id: string
  readonly email: string
  /** True when the account is on the operator's admin list (feedback inbox). */
  readonly isAdmin: boolean
}
