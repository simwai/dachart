import { describe, expect, it } from 'vitest'

import guideDe from '../user-guide/user-guide.de.md?raw'
import guideEn from '../user-guide/user-guide.en.md?raw'
import { renderGuideMarkdown } from '../apps/web/src/utils/docs/docs-render'

describe('renderGuideMarkdown', () => {
  it('renders headings, paragraphs and lists', () => {
    const html = renderGuideMarkdown('# Title\n\nIntro text.\n\n- one\n- two\n\n## Next\n\nDone.')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('<p>Intro text.</p>')
    expect(html).toContain('<ul>\n<li>one</li>\n<li>two</li>\n</ul>')
    expect(html).toContain('<h2>Next</h2>')
  })

  it('joins wrapped lines into one block', () => {
    const html = renderGuideMarkdown('- an item that\n  wraps here')
    expect(html).toContain('<li>an item that wraps here</li>')
  })

  it('renders bold and code, and escapes raw HTML', () => {
    const html = renderGuideMarkdown('A **bold** claim and `strategy()` <script>alert(1)</script>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<code>strategy()</code>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('keeps ** literal inside code spans', () => {
    const html = renderGuideMarkdown('Use `a ** b` here')
    expect(html).toContain('<code>a ** b</code>')
  })

  it('renders a fenced block verbatim, without inline markup', () => {
    const html = renderGuideMarkdown(
      'Before.\n\n```\nr_i = \\frac{a}{b} ** raw\nsecond <line>\n```\n\nAfter.',
    )
    expect(html).toContain('<pre><code>r_i = \\frac{a}{b} ** raw\nsecond &lt;line&gt;</code></pre>')
    expect(html).toContain('<p>Before.</p>')
    expect(html).toContain('<p>After.</p>')
    expect(html).not.toContain('<strong>')
  })

  it('typesets a latex fence with KaTeX instead of showing the source', () => {
    const html = renderGuideMarkdown('Before.\n\n```latex\nr_i = \\frac{a}{b}\n```\n\nAfter.')
    expect(html).toContain('<div class="guide-math">')
    expect(html).toContain('class="katex"')
    // No verbatim source block: KaTeX keeps the TeX only inside its
    // accessibility annotation, never as visible text.
    expect(html).not.toContain('<pre>')
    // A formula KaTeX could not parse would carry its error marker;
    // the guide's definition must never ship in that state.
    expect(html).not.toContain('katex-error')
  })

  it('closes an unterminated fence at the end of the input', () => {
    const html = renderGuideMarkdown('Text.\n\n```\nopen block')
    expect(html).toContain('<pre><code>open block</code></pre>')
  })
})

describe('user guides', () => {
  it('both languages carry the same section structure', () => {
    const headings = (markdown: string): string[] =>
      markdown.split('\n').filter((line) => line.startsWith('## '))
    expect(headings(guideDe).length).toBe(headings(guideEn).length)
    expect(headings(guideEn).length).toBeGreaterThanOrEqual(8)
  })

  it('both guides render to HTML with an h1 and sections', () => {
    for (const guide of [guideEn, guideDe]) {
      const html = renderGuideMarkdown(guide)
      expect(html).toContain('<h1>')
      expect(html).toContain('<h2>')
      expect(html).toContain('<li>')
    }
  })

  it('both guides typeset the STERN definition instead of showing its source', () => {
    for (const guide of [guideEn, guideDe]) {
      const html = renderGuideMarkdown(guide)
      expect(html).toContain('<div class="guide-math">')
      expect(html).toContain('class="katex"')
      expect(html).not.toContain('katex-error')
    }
  })
})
