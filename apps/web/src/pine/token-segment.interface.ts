import { type TokenKind } from './token-kind.type'

export interface TokenSegment {
  readonly text: string
  readonly kind: TokenKind
}
