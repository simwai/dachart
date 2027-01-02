// A script's kind is what its own declaration states: the source is
// the only authority, on the server as much as in the picker. A name
// that merely mentions "strategy" says nothing, and a source without
// a declaration (or a library, which is neither) gets no kind rather
// than a guessed one.

import { type ScriptKind } from './script-kind.type.js'

const DECLARATION = /^\s*(strategy|indicator|study|library)\s*\(/

export function scriptKindOf(source: string): ScriptKind | undefined {
  for (const line of source.split('\n')) {
    // A commented-out declaration is not a declaration.
    if (line.trimStart().startsWith('//')) {
      continue
    }
    const match = DECLARATION.exec(line)
    if (match === null) {
      continue
    }
    if (match[1] === 'strategy') {
      return 'strategy'
    }
    if (match[1] === 'indicator' || match[1] === 'study') {
      return 'indicator'
    }
    return undefined
  }
  return undefined
}
