import { type TokenKind } from './token-kind.type.js'
import { type TokenStyle } from './token-style.interface.js'

export interface EditorTheme {
  readonly id: string
  readonly label: string
  readonly background: string
  readonly gutterBackground: string
  readonly foreground: string
  readonly lineNumber: string
  readonly activeLine: string
  readonly selection: string
  readonly caret: string
  readonly error: string
  readonly tokens: Readonly<Record<TokenKind, TokenStyle>>
}
