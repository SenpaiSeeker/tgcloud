import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bold,
  code,
  escape_html,
  escape_markdown_v2,
  escape_markdown_v2_url,
  html,
  italic,
  link,
  mention,
  pre,
  raw,
  split_text,
  spoiler,
  strikethrough,
  truncate,
  underline,
} from '../src/lib/tgbot/format.ts';

test('escape_html escapes the five HTML characters', () => {
  assert.equal(escape_html(`<b>& "x" 'y'</b>`), '&lt;b&gt;&amp; &quot;x&quot; &#39;y&#39;&lt;/b&gt;');
});

test('escape_markdown_v2 escapes reserved characters', () => {
  assert.equal(escape_markdown_v2('a_b*c[d]'), 'a\\_b\\*c\\[d\\]');
  assert.equal(escape_markdown_v2('1. hi! (x)'), '1\\. hi\\! \\(x\\)');
  assert.equal(escape_markdown_v2_url('https://x.y/a_(b)'), 'https://x.y/a_(b\\)');
});

test('html tag escapes interpolations and preserves raw() and literal markup', () => {
  const name = '<Ann & Co>';
  const rendered = html`<b>${name}</b> ${raw('<i>ok</i>')} ${null}${undefined}${false}`;
  assert.equal(rendered, '<b>&lt;Ann &amp; Co&gt;</b> <i>ok</i> ');
  assert.equal(html`count=${2}`, 'count=2');
  assert.equal(html`${[1, '<x>']}`, '1&lt;x&gt;');
});

test('formatting helpers build safe HTML', () => {
  assert.equal(bold('a<b'), '<b>a&lt;b</b>');
  assert.equal(italic('x'), '<i>x</i>');
  assert.equal(underline('x'), '<u>x</u>');
  assert.equal(strikethrough('x'), '<s>x</s>');
  assert.equal(spoiler('x'), '<tg-spoiler>x</tg-spoiler>');
  assert.equal(code('a<b'), '<code>a&lt;b</code>');
  assert.equal(pre('a<b'), '<pre>a&lt;b</pre>');
  assert.equal(pre('a<b', 'ts'), '<pre><code class="language-ts">a&lt;b</code></pre>');
  assert.equal(link('a&b', 'https://x.y/?a=1&b=2'), '<a href="https://x.y/?a=1&amp;b=2">a&amp;b</a>');
  assert.equal(mention({ id: 7, first_name: 'A<B' }), '<a href="tg://user?id=7">A&lt;B</a>');
  assert.equal(mention({ id: 7, first_name: 'Ann' }, 'label'), '<a href="tg://user?id=7">label</a>');
});

test('split_text keeps chunks under the limit and preserves content', () => {
  const text = 'word '.repeat(500).trim();
  const chunks = split_text(text, 100);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.length <= 100);
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '));
});

test('split_text prefers paragraph breaks and handles short strings', () => {
  assert.deepEqual(split_text('', 100), []);
  assert.deepEqual(split_text('hello', 100), ['hello']);
  const chunks = split_text(`${'a'.repeat(50)}\n\n${'b'.repeat(50)}`, 60);
  assert.deepEqual(chunks, ['a'.repeat(50), 'b'.repeat(50)]);
});

test('split_text never splits a surrogate pair', () => {
  const chunks = split_text('😀'.repeat(5), 3);
  for (const chunk of chunks) {
    assert.ok(chunk.isWellFormed(), 'chunk is well-formed UTF-16');
    assert.ok(chunk.length <= 3);
  }
  assert.equal(chunks.join(''), '😀'.repeat(5));
});

test('split_text validates limit', () => {
  assert.throws(() => split_text('x', 0), RangeError);
  assert.throws(() => split_text('x', 1.5), RangeError);
});

test('truncate cuts on the ellipsis and respects surrogate pairs', () => {
  assert.equal(truncate('hello', 10), 'hello');
  assert.equal(truncate('hello world', 8), 'hello w…');
  assert.equal(truncate('hello', 0), '');
  const cut = truncate('😀😀😀', 3);
  assert.equal(cut, '😀…');
  assert.ok(cut.isWellFormed());
});
