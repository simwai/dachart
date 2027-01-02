import { type PaperOrderRecord } from './paper-order.interface.js'

/** The order journal's storage surface. The execution engine is the
 * only writer of order state; the service implements this over the
 * paper database, and tests implement it in memory. */
export interface PaperOrderStore {
  findOrder(instanceId: string, intentId: string): Promise<PaperOrderRecord | undefined>
  saveOrder(order: PaperOrderRecord): Promise<void>
  /** Orders that have not reached a terminal state. */
  listOpenOrders(instanceId: string): Promise<readonly PaperOrderRecord[]>
}
