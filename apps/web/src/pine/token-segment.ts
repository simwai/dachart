import type { TokenKind } from "./editor-themes"

export interface TokenSegment {
  readonly text: string
  readonly kind: TokenKind
}
