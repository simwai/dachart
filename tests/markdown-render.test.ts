import { describe, expect, it } from 'vitest'

import { renderMarkdown } from '../apps/web/src/community/render-markdown.js'

// Simon's order (2027-01-02): Community publications render
// Markdown — safely. The renderer escapes raw HTML by construction
// (markdown-it, html: false) and validates link targets, so a
// hostile publication can carry no script, no handler and no
// javascript: link onto the page.
describe('renderMarkdown', () => {
  it('renders the publication vocabulary: headings, emphasis, lists, code, tables', () => {
    const html = renderMarkdown(
      [
        '# Title',
        '',
        'Some **bold** and *italic* text with `inline code`.',
        '',
        '- one',
        '- two',
        '',
        '```',
        'const x = 1',
        '```',
        '',
        '| A | B |',
        '| - | - |',
        '| 1 | 2 |',
      ].join('\n'),
    )
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<em>italic</em>')
    expect(html).toContain('<code>inline code</code>')
    expect(html).toContain('<li>one</li>')
    expect(html).toContain('<pre><code>const x = 1')
    expect(html).toContain('<table>')
    expect(html).toContain('<td>1</td>')
  })

  it('renders links in a new tab with a session-safe rel', () => {
    const html = renderMarkdown('[docs](https://example.com/guide)')
    expect(html).toContain('href="https://example.com/guide"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('keeps a plain-text publication’s line breaks, as the old pre-wrap rendering did', () => {
    const html = renderMarkdown('first line\nsecond line\n\nnew paragraph')
    expect(html).toContain('first line<br>\nsecond line')
    expect(html).toContain('<p>new paragraph</p>')
  })

  it('escapes a script tag in the source instead of passing it through', () => {
    const html = renderMarkdown('hello <script>alert(1)</script> world')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('escapes an event-handler payload instead of passing it through', () => {
    const html = renderMarkdown('<img src="x" onerror="alert(1)">')
    // No live element and no live attribute: the payload survives
    // only as inert, visible text.
    expect(html).not.toContain('<img')
    expect(html).not.toContain('onerror="')
    expect(html).toContain('&lt;img')
  })

  it('refuses a javascript: link target', () => {
    const html = renderMarkdown('[click](javascript:alert(1))')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href="javascript:')
  })

  it('refuses a data: link target', () => {
    const html = renderMarkdown('[click](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href="data:')
  })

  it('escapes raw HTML anchors, handlers included', () => {
    const html = renderMarkdown('<a href="https://example.com" onclick="evil()">x</a>')
    expect(html).not.toContain('onclick="')
    expect(html).not.toContain('<a href="https://example.com"')
    expect(html).toContain('&lt;a href=')
  })
})
