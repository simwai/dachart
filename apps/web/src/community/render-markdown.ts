import MarkdownIt from 'markdown-it'

// Markdown for publication descriptions (Simon, 2027-01-02),
// rendered safely by construction:
// - html: false — raw HTML in the source is escaped, never passed
//   through, so no script, event handler or foreign element can
//   reach the page through a publication;
// - markdown-it's own link validation rejects javascript:, vbscript:
//   and data: link targets;
// - breaks: true — a single newline renders as a line break, so
//   existing plain-text publications keep the line structure they
//   had under the old pre-wrap rendering.
// Links open in a new tab with rel="noopener noreferrer" so a
// publication cannot hijack the reader's session.
const md = new MarkdownIt({ html: false, breaks: true, linkify: false })

const defaultLinkOpen =
  md.renderer.rules.link_open ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  if (token !== undefined) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  return defaultLinkOpen(tokens, idx, options, env, self)
}

export function renderMarkdown(source: string): string {
  return md.render(source)
}
