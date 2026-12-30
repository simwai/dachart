// Renders the user-guide markdown (user-guide/user-guide.*.md) into HTML.
//
// The guide files are the single source of truth for the in-app
// documentation page, so this renderer deliberately covers only the
// small markdown subset the guides are written in: headings, wrapped
// paragraphs, bullet and numbered lists, bold and inline code, and
// fenced blocks. A fence tagged `latex` (the STERN definition in the
// guides) is typeset with KaTeX, one display formula per line, like
// the tester dialog renders the same definition; every other fence
// stays verbatim source. Keeping the subset small keeps the
// renderer auditable; a guide that needs a new construct extends
// this file and its test together.
import katex from "katex"

interface Block {
  readonly kind: "heading" | "paragraph" | "list-item" | "ordered-item" | "code"
  readonly level: number
  readonly text: string
  /** Fence info string for code blocks ("" when the fence is untagged). */
  readonly lang: string
}

function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = []
  // Inside a fence, lines are content, not structure: they accumulate
  // untouched until the closing fence, so wrapped-line joining and
  // inline markup never reach them.
  let fenceLines: string[] | undefined
  let fenceLang = ""
  const closeFence = (): void => {
    if (fenceLines !== undefined) {
      blocks.push({ kind: "code", level: 0, text: fenceLines.join("\n"), lang: fenceLang })
      fenceLines = undefined
      fenceLang = ""
    }
  }
  for (const rawLine of markdown.split("\n")) {
    const line = rawLine.trimEnd()
    if (fenceLines !== undefined) {
      if (line.trimStart().startsWith("```")) {
        closeFence()
      } else {
        fenceLines.push(rawLine)
      }
      continue
    }
    if (line.trimStart().startsWith("```")) {
      fenceLines = []
      fenceLang = line.trimStart().slice(3).trim()
      continue
    }
    const heading = /^(#{1,3}) (.+)$/.exec(line)
    if (heading) {
      // Both groups are required by the pattern, so the fallbacks only
      // satisfy indexed-access checking and never trigger in practice.
      blocks.push({
        kind: "heading",
        level: (heading[1] ?? "").length,
        text: heading[2] ?? "",
        lang: "",
      })
      continue
    }
    if (line.startsWith("- ")) {
      blocks.push({ kind: "list-item", level: 0, text: line.slice(2), lang: "" })
      continue
    }
    const ordered = /^\d+\. (.+)$/.exec(line)
    if (ordered) {
      blocks.push({ kind: "ordered-item", level: 0, text: ordered[1] ?? "", lang: "" })
      continue
    }
    if (line.trim() === "") {
      continue
    }
    // A plain line either starts a paragraph or continues the previous
    // block: the guides wrap long paragraphs and list items across
    // lines, and the wrap is layout, not structure. A code block never
    // absorbs a following line: its content is complete at the fence.
    const previous = blocks[blocks.length - 1]
    if (previous && previous.kind !== "heading" && previous.kind !== "code") {
      blocks[blocks.length - 1] = { ...previous, text: `${previous.text} ${line.trim()}` }
    } else {
      blocks.push({ kind: "paragraph", level: 0, text: line.trim(), lang: "" })
    }
  }
  closeFence()
  return blocks
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function renderInline(text: string): string {
  // Code spans are lifted out before bold is applied so a `**` inside
  // backticks stays literal text.
  const codeSpans: string[] = []
  const withoutCode = escapeHtml(text).replace(/`([^`]+)`/g, (_match, code: string) => {
    codeSpans.push(code)
    return `\u0000${codeSpans.length - 1}\u0000`
  })
  const withBold = withoutCode.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  return withBold.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => {
    return `<code>${codeSpans[Number(index)] ?? ""}</code>`
  })
}

// One display formula per source line, matching the step layout of
// the tester dialog. throwOnError stays off for the same reason as
// there: a bad string degrades to KaTeX's red source text in place
// instead of breaking the whole page, and the renderer test fails on
// that marker so a typo cannot ship silently.
function renderLatexBlock(text: string): string {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map(
      (line) =>
        `<div class="guide-math-line">${katex.renderToString(line, { displayMode: true, throwOnError: false })}</div>`,
    )
  return `<div class="guide-math">${lines.join("")}</div>`
}

export function renderGuideMarkdown(markdown: string): string {
  const blocks = parseBlocks(markdown)
  const html: string[] = []
  let openList: "ul" | "ol" | undefined
  const closeList = (): void => {
    if (openList) {
      html.push(`</${openList}>`)
      openList = undefined
    }
  }
  for (const block of blocks) {
    if (block.kind === "list-item" || block.kind === "ordered-item") {
      const tag = block.kind === "list-item" ? "ul" : "ol"
      if (openList !== tag) {
        closeList()
        html.push(`<${tag}>`)
        openList = tag
      }
      html.push(`<li>${renderInline(block.text)}</li>`)
      continue
    }
    closeList()
    if (block.kind === "heading") {
      html.push(`<h${block.level}>${renderInline(block.text)}</h${block.level}>`)
    } else if (block.kind === "code" && block.lang === "latex") {
      html.push(renderLatexBlock(block.text))
    } else if (block.kind === "code") {
      // Escaped only, never inline-rendered: the block is source, and
      // its backslashes and braces are the content, not markup.
      html.push(`<pre><code>${escapeHtml(block.text)}</code></pre>`)
    } else {
      html.push(`<p>${renderInline(block.text)}</p>`)
    }
  }
  closeList()
  return html.join("\n")
}
