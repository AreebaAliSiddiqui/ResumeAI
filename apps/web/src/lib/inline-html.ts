/**
 * Conversion between stored resume text and the inline rich text editor.
 *
 * Text is stored one paragraph per line. A line is HTML only if it contains one of the tags below,
 * otherwise it is plain text. `_INLINE_TAG_RE` in the API's rendering/view.py must match.
 */
const INLINE_TAG = /<\/?(?:strong|b|em|i|a|p)(?:\s+[^>]*)?>/;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function decodeHtml(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

export function toEditorHtml(value: string): string {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '<p></p>';
  return lines
    .map((line) => {
      if (!INLINE_TAG.test(line)) return `<p>${escapeHtml(line)}</p>`;
      return line.startsWith('<p>') ? line : `<p>${line}</p>`;
    })
    .join('');
}

function toStoredLine(html: string): string {
  if (INLINE_TAG.test(html)) return html;
  const text = decodeHtml(html).trim();
  // Text that only looks like a tag stays encoded, inside a paragraph that marks it as HTML.
  return INLINE_TAG.test(text) ? `<p>${html}</p>` : text;
}

export function fromEditorHtml(html: string, separator = '\n'): string {
  return Array.from(html.matchAll(/<p>(.*?)<\/p>/gs), ([, inner = '']) =>
    toStoredLine(inner.replace(/<br[^>]*>/g, '').trim()),
  )
    .filter(Boolean)
    .join(separator);
}
