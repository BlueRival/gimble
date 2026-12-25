import { describe, expect, it } from 'vitest';
import { bodyOf, htmlToText, textToHtml } from '../../../src/fields/html.js';

describe('text and HTML', () => {
  it.each([
    ['a < b & c > d', 'a &lt; b &amp; c &gt; d'],
    ['one\ntwo\r\nthree', 'one<br>two<br>three'],
    ['Write &lt; for <', 'Write &amp;lt; for &lt;'],
  ])('sends %j as HTML that reads back as the same text', (text, html) => {
    expect(textToHtml(text)).toBe(html);
    expect(htmlToText(html)).toBe(text.replaceAll('\r\n', '\n'));
  });

  it('starts a new line where a block, a list item or a line break ends', () => {
    expect(htmlToText('<div class="x"><P>one</P><p>two<br/>three</p><ul><li>four</li></ul></div>')).toBe(
      'one\ntwo\nthree\nfour',
    );
  });

  it('reads named and numbered characters, and leaves what is not one', () => {
    expect(htmlToText('&quot;&#39;&#x41;&nbsp;&constructor; &#x110000; &#xzz; R&D')).toBe(
      '"\'A &constructor; &#x110000; &#xzz; R&D',
    );
  });

  it('keeps a < that starts no tag', () => {
    expect(htmlToText('a < b, c <d> e < f > g <!-- x -->')).toBe('a < b, c  e < f > g');
  });

  it('takes no longer for a very long word after a <', () => {
    const text = `<${'a'.repeat(300_000)}`;
    expect(htmlToText(text)).toBe(text);
  });

  it('gives a body as plain text and as HTML, without plain text when the HTML has none', () => {
    expect(['<p>one</p>', '<p></p>', undefined].map(bodyOf)).toEqual([
      { body: 'one', bodyHtml: '<p>one</p>' },
      { bodyHtml: '<p></p>' },
      {},
    ]);
  });
});
