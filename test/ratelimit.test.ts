import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from '../src/lib/tgbot/bot.ts';
import { rate_limit } from '../src/lib/tgbot/ratelimit.ts';
import { calls_of, make_runtime, message, user } from './helpers.ts';

function setup(options: Parameters<typeof rate_limit>[0]) {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  bot.use(rate_limit(options));
  bot.command('ping', (ctx) => ctx.reply('pong'));
  const texts = () => calls_of(h.calls, 'sendMessage').map((c) => c.params.text as string);
  const say = (from_id = 1) =>
    bot.dispatch('message', message({ text: '/ping', chat: { id: from_id, type: 'private' }, from: user({ id: from_id }) }));
  return { h, bot, texts, say };
}

test('rate_limit allows up to limit, then blocks with on_limited text', async () => {
  const t = setup({ limit: 2, window: 60, prefix: 'test', on_limited: 'slow down' });

  await t.say();
  await t.say();
  await t.say();

  assert.deepEqual(t.texts(), ['pong', 'pong', 'slow down']);
  assert.equal(t.h.cache.incr_log.length, 3);
  assert.deepEqual(t.h.cache.incr_log[0]?.options, { ttl: 60 });
  const counter_key = t.h.cache.incr_log[0]?.key as string;
  assert.equal(t.h.cache.map.get(counter_key), 3);
  assert.ok(counter_key.includes('test'));
});

test('rate_limit is per user and silent without on_limited', async () => {
  const t = setup({ limit: 1, window: 30, prefix: 'silent' });

  await t.say(1);
  await t.say(1);
  await t.say(2);

  assert.deepEqual(t.texts(), ['pong', 'pong']);
  assert.equal(t.h.cache.incr_log.length, 3);
});

test('rate_limit supports chat scope, global scope, custom key and kv storage', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  bot.use(rate_limit({ limit: 1, window: 10, prefix: 'custom', storage: 'kv', key: (ctx) => `k-${ctx.text}` }));
  bot.on('message', (ctx) => ctx.reply(`ok:${ctx.text}`));

  await bot.dispatch('message', message({ text: 'same' }));
  await bot.dispatch('message', message({ text: 'same' }));
  await bot.dispatch('message', message({ text: 'other' }));

  assert.deepEqual(calls_of(h.calls, 'sendMessage').map((c) => c.params.text), ['ok:same', 'ok:other']);
  assert.equal(h.kv.incr_log.length, 3);
  assert.equal(h.cache.incr_log.length, 0);

  const h2 = make_runtime();
  const bot2 = new Bot({ runtime: h2.runtime });
  bot2.use(rate_limit({ limit: 1, window: 10, prefix: 'g', scope: 'global' }));
  bot2.on('message', (ctx) => ctx.reply('ok'));
  await bot2.dispatch('message', message({ text: 'a', from: user({ id: 1 }) }));
  await bot2.dispatch('message', message({ text: 'b', from: user({ id: 2 }) }));
  assert.deepEqual(calls_of(h2.calls, 'sendMessage').map((c) => c.params.text), ['ok']);
});

test('rate_limit validates options', () => {
  assert.throws(() => rate_limit({ limit: 0, window: 10 }), RangeError);
  assert.throws(() => rate_limit({ limit: 1, window: 0 }), RangeError);
  assert.throws(() => rate_limit({ limit: 1, window: 2_592_001 }), RangeError);
});
