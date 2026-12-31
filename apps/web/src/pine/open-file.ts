import { err, from, ok, type Result } from "super-result"

import { i18n } from "../i18n"

// A local Pine file is an editor draft, not a library script: it only
// becomes one when the user saves, so the cap mirrors what a hand-written
// script needs while keeping a stray binary or log file out of the editor.
export const MAX_PINE_FILE_BYTES = 512 * 1024

export const PINE_FILE_ACCEPT = ".pine,.txt"

export interface OpenedPineFile {
  readonly title: string
  readonly source: string
}

const MAX_SCRIPT_NAME_LENGTH = 60

export function isPineFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase()
  return lower.endsWith(".pine") || lower.endsWith(".txt")
}

export function pineTitleFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName
  const stripped = base.replace(/\.(pine|txt)$/i, "").trim()
  const title = stripped.length > 0 ? stripped : i18n.global.t("pine.editor.untitledScript")
  return title.slice(0, MAX_SCRIPT_NAME_LENGTH)
}

// The editor and the Pine engine work in LF; a Windows-authored file
// would otherwise carry a stray carriage return on every line.
export function normalisePineSource(text: string): string {
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  return withoutBom.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
}

export function openedPineFile(fileName: string, text: string): Result<OpenedPineFile, Error> {
  if (!isPineFileName(fileName)) {
    return err(new Error("Only .pine and .txt files can be opened."))
  }
  if (text.includes("\0")) {
    return err(new Error("That file does not look like text, so it cannot be opened as a script."))
  }
  const source = normalisePineSource(text)
  if (source.trim().length === 0) {
    return err(new Error("That file is empty, so there is no script to open."))
  }
  return ok({ title: pineTitleFromFileName(fileName), source })
}

export async function readPineFile(file: File): Promise<Result<OpenedPineFile, Error>> {
  if (!isPineFileName(file.name)) {
    return err(new Error("Only .pine and .txt files can be opened."))
  }
  if (file.size > MAX_PINE_FILE_BYTES) {
    return err(
      new Error(`That file is too large to open (limit ${MAX_PINE_FILE_BYTES / 1024} KB).`),
    )
  }
  const text = await from(file.text())
  if (!text.ok) {
    return err(new Error("That file could not be read as text."))
  }
  return openedPineFile(file.name, text.value)
}
