import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from '../src/lib/tgbot/bot.ts';
import { Context } from '../src/lib/tgbot/context.ts';
import { Conversation } from '../src/lib/tgbot/conversation.ts';
import { calls_of, make_runtime, message, user } from './helpers.ts';

interface Signup {
  name: string;
  color: string;
}

function setup() {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  const done: Signup[] = [];
  const cancelled: Signup[] = [];

  const conv = new Conversation<Signup>({
    name: 'signup',
    session: { ttl: 600, scope: 'chat_user' },
    cancel_commands: ['cancel'],
    cancel_text: 'cancelled',
    non_text_text: 'text only',
    steps: [
      {
        prompt: 'name?',
        on_text: (_ctx, text, data) => {
          if (text.trim().length < 2) return 'bad name';
          data.name = text.trim();
        },
      },
      {
        prompt: (_ctx, data) => `color for ${data.name}?`,
        on_text: (_ctx, text, data) => {
          data.color = text.trim();
        },
      },
    ],
    on_done: (_ctx, data) => {
      done.push({ ...data });
    },
    on_cancel: (_ctx, data) => {
      cancelled.push({ ...data });
    },
  });

  bot.use(conv.middleware());
  bot.command('signup', (ctx) => conv.start(ctx));
  bot.command('help', (ctx) => ctx.reply('help!'));
  bot.otherwise((ctx) => ctx.reply(`fallback:${ctx.text ?? ''}`));

  const sent_texts = () => calls_of(h.calls, 'sendMessage').map((c) => c.params.text as string);
  const say = (text: string, from_id = 100, chat_id = 100) =>
    bot.dispatch('message', message({ text, chat: { id: chat_id, type: 'private' }, from: user({ id: from_id }) }));

  return { h, bot, conv, done, cancelled, sent_texts, say };
}

test('conversation walks through steps, rejects invalid input, and completes', async () => {
  const t = setup();

  await t.say('/signup');
  assert.deepEqual(t.sent_texts(), ['name?']);

  const other_ctx = new Context({
    type: 'message',
    payload: message({ chat: { id: 999, type: 'private' }, from: user({ id: 999 }) }),
    runtime: t.h.runtime,
  });
  assert.equal(await t.conv.is_active(other_ctx), false, 'is_active for a different user is false');

  await t.say('x', 100);
  assert.deepEqual(t.sent_texts(), ['name?', 'bad name']);

  await t.say('Ann', 100);
  assert.deepEqual(t.sent_texts(), ['name?', 'bad name', 'color for Ann?']);

  await t.say('blue', 100);
  assert.deepEqual(t.done, [{ name: 'Ann', color: 'blue' }]);
  assert.equal(t.sent_texts().length, 3, 'no prompt after the last step');

  // state is cleared: the next message goes to the normal fallback
  await t.say('hello', 100);
  assert.equal(t.sent_texts().at(-1), 'fallback:hello');

  // starting again uses fresh data
  await t.say('/signup', 100);
  await t.say('Bob', 100);
  await t.say('green', 100);
  assert.deepEqual(t.done, [
    { name: 'Ann', color: 'blue' },
    { name: 'Bob', color: 'green' },
  ]);
});

test('conversation cancel clears state and calls on_cancel', async () => {
  const t = setup();
  await t.say('/signup');
  await t.say('Ann');
  await t.say('/cancel');

  assert.deepEqual(t.cancelled, [{ name: 'Ann' }]);
  assert.equal(t.sent_texts().at(-1), 'color for Ann?', 'cancel runs on_cancel, which sends nothing here');

  await t.say('plain');
  assert.equal(t.sent_texts().at(-1), 'fallback:plain');
});

test('other commands pass through while a conversation is active', async () => {
  const t = setup();
  await t.say('/signup');
  await t.say('/help');
  assert.equal(t.sent_texts().at(-1), 'help!');

  await t.say('Ann');
  assert.equal(t.sent_texts().at(-1), 'color for Ann?');
});

test('non-text input is consumed without advancing the step', async () => {
  const t = setup();
  await t.say('/signup');
  await t.bot.dispatch('message', message({ text: undefined, from: user({ id: 100 }), chat: { id: 100, type: 'private' } }));
  assert.equal(t.sent_texts().at(-1), 'text only');

  await t.say('Ann');
  assert.equal(t.sent_texts().at(-1), 'color for Ann?');
});

test('conversation state is per user and stored with ttl', async () => {
  const t = setup();
  await t.say('/signup', 1);
  await t.say('Ann', 1);
  await t.say('/signup', 2);
  await t.say('Bob', 2);

  const prompts = t.sent_texts().filter((s) => s.startsWith('color for'));
  assert.deepEqual(prompts, ['color for Ann?', 'color for Bob?']);

  await t.say('red', 1);
  await t.say('green', 2);
  assert.deepEqual(t.done, [
    { name: 'Ann', color: 'red' },
    { name: 'Bob', color: 'green' },
  ]);

  assert.ok(
    t.h.kv.set_log.some((entry) => entry.key.includes('conv_signup') && entry.options?.ttl === 600),
    'ttl forwarded to kv',
  );
});

test('start() sends the first prompt and is_active reflects stored state', async () => {
  const t = setup();
  const ctx = new Context({
    type: 'message',
    payload: message({ chat: { id: 100, type: 'private' }, from: user({ id: 100 }) }),
    runtime: t.h.runtime,
  });
  assert.equal(await t.conv.is_active(ctx), false);
  await t.conv.start(ctx);
  assert.equal(await t.conv.is_active(ctx), true);
  assert.deepEqual(t.sent_texts(), ['name?']);
});

test('cancel_text fallback is used when no on_cancel handler exists', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  let finished = 0;
  const conv = new Conversation<{ v: string }>({
    name: 'simple',
    cancel_text: 'bye',
    steps: [{ prompt: 'value?', on_text: (_c, text, data) => { data.v = text; } }],
    on_done: () => { finished++; },
  });
  bot.use(conv.middleware());
  bot.command('go', (ctx) => conv.start(ctx));
  await bot.dispatch('message', message({ text: '/go' }));
  await bot.dispatch('message', message({ text: '/cancel' }));
  const texts = calls_of(h.calls, 'sendMessage').map((c) => c.params.text);
  assert.deepEqual(texts, ['value?', 'bye']);
  assert.equal(finished, 0);
});
