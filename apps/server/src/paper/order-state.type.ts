/**
 * The order lifecycle states of the execution architecture
 * (live-execution spec, section 2). The execution engine owns every
 * transition; a venue client may only report the events that move an
 * order forward, and a terminal state may only be rewritten by the
 * reconciliation, from the venue's order and fill history.
 */
export type OrderState =
  | 'created'
  | 'submitted'
  | 'accepted'
  | 'partially_filled'
  | 'filled'
  | 'cancelled'
  | 'rejected'
  | 'expired'

/**
 * The events that move an order. `create` is the genesis entry of
 * every journal and moves nothing. `correct` is the reconciliation's
 * event: it may set any state, and no other caller may use it.
 */
export type OrderEvent =
  | 'create'
  | 'submit'
  | 'accept'
  | 'reject'
  | 'fill_partial'
  | 'fill'
  | 'cancel'
  | 'expire'
  | 'correct'
