import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assert_callback_data,
  callback_data,
  copy_button,
  force_reply,
  inline_button,
  inline_keyboard,
  parse_callback_data,
  remove_keyboard,
  reply_button,
  reply_keyboard,
  switch_inline_button,
  switch_inline_current_button,
  url_button,
  utf8_length,
  web_app_button,
} from '../src/lib/tgbot/keyboard.ts';
import { TgError } from '../src/lib/tgbot/types.ts';

test('callback_data packs and parse_callback_data unpacks parts', () => {
  const data = callback_data('menu', 'open', 42);
  assert.equal(data, 'menu:open:42');
  assert.deepEqual(parse_callback_data(data), { namespace: 'menu', parts: ['open', '42'] });

  const tricky = callback_data('ns', 'a:b', '100%', 'ü', 'x/y');
  assert.deepEqual(parse_callback_data(tricky), { namespace: 'ns', parts: ['a:b', '100%', 'ü', 'x/y'] });
});

test('callback_data enforces the 64-byte Telegram limit', () => {
  assert.equal(assert_callback_data('x'.repeat(64)), 'x'.repeat(64));
  assert.throws(() => assert_callback_data('x'.repeat(65)), (err: unknown) => {
    return err instanceof TgError && err.code === 'CALLBACK_DATA_TOO_LONG';
  });
  assert.equal(utf8_length('😀'), 4);
  assert.ok(callback_data('ns', '😀'.repeat(5)).length > 0, 'URI-encoded parts fit in 64 bytes');
  assert.throws(() => callback_data('ns', '😀'.repeat(6)));
  assert.throws(() => callback_data(''));
});

test('utf8_length matches TextEncoder', () => {
  const samples = ['', 'abc', 'é', '€', '😀', 'aé€😀'];
  for (const s of samples) assert.equal(utf8_length(s), new TextEncoder().encode(s).length);
});

test('inline button helpers produce Bot API shapes', () => {
  assert.deepEqual(inline_button('Go', 'go:1'), { text: 'Go', callback_data: 'go:1' });
  assert.deepEqual(inline_button('Go', 'go', { style: 'primary' }), { text: 'Go', callback_data: 'go', style: 'primary' });
  assert.deepEqual(url_button('Site', 'https://ex.com'), { text: 'Site', url: 'https://ex.com' });
  assert.deepEqual(web_app_button('App', 'https://app.tg'), { text: 'App', web_app: { url: 'https://app.tg' } });
  assert.deepEqual(switch_inline_button('Search', 'q'), { text: 'Search', switch_inline_query: 'q' });
  assert.deepEqual(switch_inline_current_button('Here', ''), { text: 'Here', switch_inline_query_current_chat: '' });
  assert.deepEqual(copy_button('Copy', 'secret'), { text: 'Copy', copy_text: { text: 'secret' } });
  assert.deepEqual(inline_keyboard([[inline_button('A', 'a')], [inline_button('B', 'b')]]), {
    inline_keyboard: [[{ text: 'A', callback_data: 'a' }], [{ text: 'B', callback_data: 'b' }]],
  });
  assert.throws(() => inline_button('bad', 'x'.repeat(65)));
});

test('reply keyboard helpers', () => {
  assert.deepEqual(reply_button('Yes'), { text: 'Yes' });
  assert.deepEqual(reply_keyboard([['Menu', 'Help'], [reply_button('Done')]], { resize_keyboard: true }), {
    resize_keyboard: true,
    keyboard: [[{ text: 'Menu' }, { text: 'Help' }], [{ text: 'Done' }]],
  });
  assert.deepEqual(remove_keyboard(), { remove_keyboard: true });
  assert.deepEqual(remove_keyboard(true), { remove_keyboard: true, selective: true });
  assert.deepEqual(force_reply(), { force_reply: true });
  assert.deepEqual(force_reply('Type here', true), {
    force_reply: true,
    input_field_placeholder: 'Type here',
    selective: true,
  });
});
