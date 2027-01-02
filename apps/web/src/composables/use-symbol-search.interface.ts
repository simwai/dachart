import { type Ref } from 'vue'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'

/** The reactive search state the symbol search composable hands to
 * its pane: the query being typed, the latest hits, and the two
 * status flags the result list renders from. */
export interface UseSymbolSearch {
  readonly query: Ref<string>
  readonly results: Ref<readonly SymbolHit[]>
  readonly loading: Ref<boolean>
  readonly error: Ref<string | undefined>
}
