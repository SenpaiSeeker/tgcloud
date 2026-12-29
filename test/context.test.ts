import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Context } from '../src/lib/tgbot/context.ts';
import { TgError } from '../src/lib/tgbot/types.ts';
import { callback_query, chat, calls_of, make_runtime, message, user } from './helpers.ts';

test('message Context getters', () => {
  const h = make_runtime();
  const msg = message({
    chat: chat({ id: -100, type: 'supergroup' }),
    from: user({ id: 7, first_name: 'Bob' }),
    text: '/echo hello  world',
  });
  const ctx = new Context({ type: 'message', payload: msg, runtime: h.runtime });
  assert.equal(ctx.type, 'message');
  assert.equal(ctx.payload, msg);
  assert.equal(ctx.message, msg);
  assert.equal(ctx.chat_id, -100);
  assert.equal(ctx.user_id, 7);
  assert.equal(ctx.chat?.type, 'supergroup');
  assert.equal(ctx.from?.first_name, 'Bob');
  assert.equal(ctx.text, '/echo hello  world');
  assert.equal(ctx.command?.name, 'echo');
  assert.equal(ctx.args, 'hello  world');
  assert.equal(ctx.callback_query, undefined);
  assert.equal(ctx.api, h.runtime.api);
});

test('reply helpers hit the Bot API with the right parameters', async () => {
  const h = make_runtime();
  const ctx = new Context({ type: 'message', payload: message({ chat: chat({ id: 55 }) }), runtime: h.runtime });

  const sent = await ctx.reply('hi');
  assert.equal((sent as { text?: string }).text, 'hi');
  assert.deepEqual(h.calls[0], { method: 'sendMessage', params: { chat_id: 55, text: 'hi' } });

  await ctx.reply_html('<b>x</b>');
  assert.deepEqual(h.calls[1]?.params, { chat_id: 55, text: '<b>x</b>', parse_mode: 'HTML' });

  await ctx.reply_markdown('x\\.');
  assert.deepEqual(h.calls[2]?.params, { chat_id: 55, text: 'x\\.', parse_mode: 'MarkdownV2' });

  await ctx.reply_photo('file-photo', { caption: 'pic' });
  assert.deepEqual(h.calls[3], { method: 'sendPhoto', params: { chat_id: 55, photo: 'file-photo', caption: 'pic' } });

  await ctx.reply_document('file-doc');
  assert.equal(h.calls[4]?.method, 'sendDocument');
  assert.equal(h.calls[4]?.params.document, 'file-doc');

  await ctx.reply_video('file-video');
  assert.equal(h.calls[5]?.method, 'sendVideo');

  await ctx.reply_media_group([
    { type: 'photo', media: 'file-1' } as any,
    { type: 'photo', media: 'file-2' } as any,
  ]);
  assert.equal(h.calls[6]?.method, 'sendMediaGroup');
  assert.equal(h.calls[6]?.params.media.length, 2);

  await ctx.reply_location(1.5, 2.5);
  assert.deepEqual(h.calls[7]?.params, { chat_id: 55, latitude: 1.5, longitude: 2.5 });

  await ctx.chat_action('typing');
  assert.deepEqual(h.calls[8], { method: 'sendChatAction', params: { chat_id: 55, action: 'typing' } });
});

test('reply_rich sends sendRichMessage with html or an InputRichMessage', async () => {
  const h = make_runtime();
  const ctx = new Context({ type: 'message', payload: message({ chat: chat({ id: 55 }) }), runtime: h.runtime });

  await ctx.reply_rich('<table></table>');
  assert.deepEqual(h.calls[0], {
    method: 'sendRichMessage',
    params: { chat_id: 55, rich_message: { html: '<table></table>' } },
  });

  await ctx.reply_rich({ html: '<b>x</b>' }, { disable_notification: true });
  assert.deepEqual(h.calls[1], {
    method: 'sendRichMessage',
    params: { disable_notification: true, chat_id: 55, rich_message: { html: '<b>x</b>' } },
  });

  const no_chat = new Context({ type: 'poll', payload: { id: 'p1' } as any, runtime: h.runtime });
  await assert.rejects(() => no_chat.reply_rich('x'), (err: unknown) => err instanceof TgError && err.code === 'NO_CHAT');
});

test('reply_long splits plain text into <= 4096 char messages', async () => {
  const h = make_runtime();
  const ctx = new Context({ type: 'message', payload: message({ chat: chat({ id: 55 }) }), runtime: h.runtime });
  const texts = await ctx.reply_long('a'.repeat(9000));
  assert.equal(texts.length, 3);
  const sends = calls_of(h.calls, 'sendMessage');
  assert.deepEqual(sends.map((c) => c.params.text.length), [4096, 4096, 808]);
  assert.ok(sends.every((c) => c.params.chat_id === 55));
});

test('reply throws TgError NO_CHAT when there is no chat', async () => {
  const h = make_runtime();
  const ctx = new Context({ type: 'poll', payload: { id: 'p1' } as any, runtime: h.runtime });
  await assert.rejects(() => ctx.reply('x'), (err: unknown) => err instanceof TgError && err.code === 'NO_CHAT');
});

test('callback query context: answer, edit, edit_markup, delete, react', async () => {
  const h = make_runtime();
  const cb = callback_query({
    id: 'cb-9',
    data: 'menu:help',
    from: user({ id: 7 }),
    message: message({ message_id: 10, chat: chat({ id: -5 }), text: undefined }),
  });
  const ctx = new Context({ type: 'callback_query', payload: cb, runtime: h.runtime });

  assert.equal(ctx.data, 'menu:help');
  assert.equal(ctx.chat_id, -5);
  assert.equal(ctx.user_id, 7);
  assert.equal(ctx.text, undefined);
  assert.equal(ctx.callback_query, cb);
  assert.equal(ctx.message?.message_id, 10);
  ctx.state.callback_rest = 'open:42';
  assert.deepEqual(ctx.callback_parts, ['open', '42']);

  await ctx.answer('ok');
  assert.deepEqual(h.calls.at(-1), {
    method: 'answerCallbackQuery',
    params: { callback_query_id: 'cb-9', text: 'ok' },
  });

  await ctx.answer();
  assert.deepEqual(h.calls.at(-1), { method: 'answerCallbackQuery', params: { callback_query_id: 'cb-9' } });

  await ctx.edit_html('<b>new</b>');
  assert.deepEqual(h.calls.at(-1), {
    method: 'editMessageText',
    params: { parse_mode: 'HTML', chat_id: -5, message_id: 10, text: '<b>new</b>' },
  });

  await ctx.edit_markup({ inline_keyboard: [] });
  assert.deepEqual(h.calls.at(-1), {
    method: 'editMessageReplyMarkup',
    params: { chat_id: -5, message_id: 10, reply_markup: { inline_keyboard: [] } },
  });

  await ctx.edit_markup();
  assert.deepEqual(h.calls.at(-1), {
    method: 'editMessageReplyMarkup',
    params: { chat_id: -5, message_id: 10 },
  });

  await ctx.delete_message();
  assert.deepEqual(h.calls.at(-1), { method: 'deleteMessage', params: { chat_id: -5, message_id: 10 } });

  await ctx.react('👍');
  assert.deepEqual(h.calls.at(-1), {
    method: 'setMessageReaction',
    params: { chat_id: -5, message_id: 10, reaction: [{ type: 'emoji', emoji: '👍' }] },
  });
});

test('inline callback query edits by inline_message_id', async () => {
  const h = make_runtime();
  const cb = callback_query({ inline_message_id: 'inline-1', message: undefined, data: 'x' });
  const ctx = new Context({ type: 'callback_query', payload: cb, runtime: h.runtime });
  assert.equal(ctx.chat_id, undefined);
  await ctx.edit('new text');
  assert.deepEqual(h.calls.at(-1), {
    method: 'editMessageText',
    params: { inline_message_id: 'inline-1', text: 'new text' },
  });
});

test('answer returns false on non-callback updates; delete_message tolerates missing messages', async () => {
  const h = make_runtime({
    deleteMessage: () => {
      throw { code: 400, description: 'Bad Request: message to delete not found' };
    },
  });
  const ctx = new Context({ type: 'message', payload: message(), runtime: h.runtime });
  assert.equal(await ctx.answer('nope'), false);
  assert.equal(await ctx.delete_message(), true);

  const poll_ctx = new Context({ type: 'poll', payload: {} as any, runtime: h.runtime });
  assert.equal(await poll_ctx.delete_message(), false);
});

test('Context.session persists per chat_user and isolates users', async () => {
  const h = make_runtime();
  const make = (chat_id: number, user_id: number) =>
    new Context({
      type: 'message',
      payload: message({ chat: chat({ id: chat_id }), from: user({ id: user_id }) }),
      runtime: h.runtime,
    });

  const a1 = make(1, 2);
  const store = a1.session<{ n: number }>('prefs', { default: () => ({ n: 0 }) });
  await store.update((d) => {
    d.n = 5;
  });

  const a2 = make(1, 2);
  assert.equal(await a2.session<{ n: number }>('prefs').get().then((s) => s.n), 5);

  const b = make(1, 3);
  assert.deepEqual(await b.session<{ n: number }>('prefs', { default: () => ({ n: 0 }) }).get(), { n: 0 });

  const other_chat = make(2, 2);
  assert.deepEqual(await other_chat.session<{ n: number }>('prefs', { default: () => ({ n: 0 }) }).get(), { n: 0 });

  const chat_scope = await a1.session<{ n: number }>('prefs', { scope: 'chat', default: () => ({ n: 0 }) }).get();
  assert.deepEqual(chat_scope, { n: 0 });
});
