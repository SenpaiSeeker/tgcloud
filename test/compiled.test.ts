// End-to-end check against the compiled tgcloud/ output that actually gets deployed.
// Requires `npm run build` first (`npm test` does it via pretest).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { __calls, __reset_mock, __tasks, kv } from './mock_sdk.ts';
import message_handler from '../tgcloud/handlers/message.js';
import callback_handler from '../tgcloud/handlers/callback_query.js';
import inline_handler from '../tgcloud/handlers/inline_query.js';
import remind_task from '../tgcloud/tasks/remind.js';
import me_endpoint from '../tgcloud/endpoints/me.js';

const user = { id: 42, is_bot: false, first_name: 'Ann', username: 'ann' };
const chat = { id: 42, type: 'private' as const };
const tg_ctx = { update: { update_id: 1 } } as any;

function msg(text: string | undefined, message_id = 1) {
  return { message_id, date: 1767000000, chat, from: user, text };
}

function sent_texts(): string[] {
  return __calls.filter((c) => c.method === 'sendMessage').map((c) => c.params.text as string);
}

test('compiled handlers: /start, /help, /id, hears, fallback', async () => {
  __reset_mock();
  await message_handler(msg('/start') as any, tg_ctx);
  const start = __calls.find((c) => c.method === 'sendMessage');
  assert.ok(start);
  assert.equal(start.params.chat_id, 42);
  assert.equal(start.params.parse_mode, 'HTML');
  assert.match(start.params.text, /Halo, Ann!/);
  assert.ok(Array.isArray(start.params.reply_markup.inline_keyboard));

  __reset_mock();
  await message_handler(msg('/help') as any, tg_ctx);
  assert.match(sent_texts()[0] ?? '', /Daftar perintah/);

  await message_handler(msg('/id') as any, tg_ctx);
  assert.match(sent_texts()[1] ?? '', /Chat ID: <code>42<\/code>/);

  await message_handler(msg('Info') as any, tg_ctx);
  assert.match(sent_texts()[2] ?? '', /tgcloud-bot/);

  await message_handler(msg('bebas') as any, tg_ctx);
  assert.equal(sent_texts()[3], 'Kamu bilang: bebas');
});

test('compiled handlers: callback menu + counter', async () => {
  __reset_mock();
  const cb = (data: string) => ({
    id: 'cb-1',
    from: user,
    chat_instance: 'ci',
    data,
    message: { message_id: 10, date: 1767000000, chat, text: 'menu' },
  });

  await callback_handler(cb('menu:help') as any, tg_ctx);
  assert.equal(__calls[0]?.method, 'answerCallbackQuery');
  assert.equal(__calls[1]?.method, 'editMessageText');
  assert.equal(__calls[1]?.params.parse_mode, 'HTML');
  assert.match(__calls[1]?.params.text, /Daftar perintah/);

  __reset_mock();
  await callback_handler(cb('counter:inc') as any, tg_ctx);
  assert.equal(__calls[0]?.params.text, 'Counter: 1');
  assert.match(__calls[1]?.params.text, /Counter kamu:<\/b> 1/);

  await callback_handler(cb('counter:inc') as any, tg_ctx);
  assert.equal(__calls.filter((c) => c.method === 'answerCallbackQuery')[1]?.params.text, 'Counter: 2');

  await callback_handler(cb('counter:reset') as any, tg_ctx);
  assert.match(__calls.filter((c) => c.method === 'editMessageText').at(-1)?.params.text, /Counter kamu:<\/b> 0/);
});

test('compiled handlers: feedback conversation persists state in kv', async () => {
  __reset_mock();
  await message_handler(msg('/feedback') as any, tg_ctx);
  assert.match(sent_texts()[0] ?? '', /Siapa nama kamu/);

  await message_handler(msg('A') as any, tg_ctx);
  assert.equal(sent_texts().at(-1), 'Nama minimal 2 karakter. Coba lagi:');

  await message_handler(msg('Ann') as any, tg_ctx);
  assert.equal(sent_texts().at(-1), 'Halo Ann, tulis feedback kamu:');

  await message_handler(msg('ok') as any, tg_ctx);
  assert.equal(sent_texts().at(-1), 'Feedback terlalu pendek. Coba lagi:');

  await message_handler(msg('keren botnya') as any, tg_ctx);
  assert.match(sent_texts().at(-1) ?? '', /Terima kasih, <b>Ann<\/b>!/);
  assert.ok([...kv.map.keys()].some((k) => k.includes('feedback_last')));

  // conversation is finished: next plain message falls through to the fallback
  await message_handler(msg('halo lagi') as any, tg_ctx);
  assert.equal(sent_texts().at(-1), 'Kamu bilang: halo lagi');
});

test('compiled handlers: inline query, /remind + task, endpoint', async () => {
  __reset_mock();
  await inline_handler({ id: 'iq-1', from: user, query: ' hi ', offset: '' } as any, tg_ctx);
  const inline = __calls.find((c) => c.method === 'answerInlineQuery');
  assert.ok(inline);
  assert.equal(inline.params.inline_query_id, 'iq-1');
  assert.equal(inline.params.results[0].input_message_content.message_text, 'hi');

  __reset_mock();
  await message_handler(msg('/remind 30 minum') as any, tg_ctx);
  assert.equal(sent_texts().at(-1), 'Oke, aku ingatkan dalam 30 detik.');
  assert.deepEqual(__tasks, [{ name: 'remind', input: { chat_id: 42, text: 'minum' }, options: { delay: 30 } }]);

  await remind_task({ chat_id: 42, text: 'minum' }, { task: { name: 'remind' } } as any);
  assert.equal(sent_texts().at(-1), 'Pengingat: minum');

  const result = await me_endpoint(
    { echo: 'halo' },
    { initData: { user: { id: 5, first_name: 'Bob' }, auth_date: 123 } } as any,
  );
  assert.deepEqual(result, { user_id: 5, first_name: 'Bob', echo: 'halo', auth_date: 123 });
});
