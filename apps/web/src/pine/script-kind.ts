// The kind rule lives in the shared package: the server derives the
// stored kind from the same declaration this module always read, so
// the picker and the account library can never disagree.
export { scriptKindOf } from '@dachart/shared/script-kind.js'
export { type ScriptKind } from '@dachart/shared/script-kind.type.js'
