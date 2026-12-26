import { describe, expect, it } from 'vitest';

import { fromEditorHtml, toEditorHtml } from './inline-html';

describe('inline-html', () => {
  it('stores text without formatting as plain text', () => {
    expect(fromEditorHtml('<p>R&amp;D, p95 &lt;50ms</p>')).toBe('R&D, p95 <50ms');
    expect(fromEditorHtml('<p><strong>R&amp;D</strong> lead</p>')).toBe(
      '<strong>R&amp;D</strong> lead',
    );
    expect(fromEditorHtml('<p></p>')).toBe('');
  });

  it('separates paragraphs', () => {
    expect(fromEditorHtml('<p>First.</p><p></p><p>Second.</p>')).toBe('First.\nSecond.');
    expect(fromEditorHtml('<p>First.</p><p>Second.</p>', ' ')).toBe('First. Second.');
  });

  it.each([
    'Uses List<String> daily',
    'R&D &amp; more',
    'First.\nSecond.',
    '<strong>R&amp;D</strong> lead\nR&D',
    '<p>The &lt;strong&gt; tag</p>',
  ])('keeps %j unchanged through the editor', (value) => {
    expect(fromEditorHtml(toEditorHtml(value))).toBe(value);
  });
});
