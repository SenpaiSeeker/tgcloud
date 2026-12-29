import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from '../src/lib/tgbot/bot.ts';
import { callback_query, inline_query, make_runtime, message, update } from './helpers.ts';

test('middleware chain runs in order and handlers are terminal unless next() is called', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  const log: string[] = [];

  bot.use(async (_ctx, next) => {
    log.push('m1-before');
    await next();
    log.push('m1-after');
  });
  bot.use(async (_ctx, next) => {
    log.push('m2');
    await next();
  });
  bot.command('go', () => {
    log.push('handler');
  });
  bot.otherwise(() => {
    log.push('fallback');
  });

  const handled = await bot.dispatch('message', message({ text: '/go' }));
  assert.equal(handled, true);
  assert.deepEqual(log, ['m1-before', 'm2', 'handler', 'm1-after']);

  log.length = 0;
  await bot.dispatch('message', message({ text: 'unknown' }));
  assert.deepEqual(log, ['m1-before', 'm2', 'fallback', 'm1-after']);
});

test('middleware can short-circuit without calling next()', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  const log: string[] = [];
  bot.use(async (ctx, next) => {
    if (ctx.text === 'blocked') {
      log.push('blocked');
      return;
    }
    await next();
  });
  bot.on('message', () => {
    log.push('handler');
  });

  assert.equal(await bot.dispatch('message', message({ text: 'blocked' })), true);
  assert.deepEqual(log, ['blocked']);
  await bot.dispatch('message', message({ text: 'ok' }));
  assert.deepEqual(log, ['blocked', 'handler']);
});

test('commands, mentions, hears and otherwise', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime, username: '@MyBot' });
  const log: string[] = [];

  bot.command(['start', 'help'], (ctx) => {
    log.push(`cmd:${ctx.command?.name}:${ctx.args}`);
  });
  bot.hears(/^echo (.+)$/, (ctx) => {
    log.push(`re:${ctx.hears_match?.[1]}`);
  });
  bot.hears('ping', () => {
    log.push('substr');
  });
  bot.otherwise((ctx) => {
    log.push(`fallback:${ctx.text ?? ctx.type}`);
  });

  await bot.dispatch('message', message({ text: '/START@mybot hi there' }));
  await bot.dispatch('message', message({ text: '/start@otherbot hi' }));
  await bot.dispatch('message', message({ text: '/help' }));
  await bot.dispatch('message', message({ text: 'echo foo' }));
  await bot.dispatch('message', message({ text: 'xx ping yy' }));
  await bot.dispatch('message', message({ text: 'nothing' }));

  assert.deepEqual(log, [
    'cmd:start:hi there',
    'fallback:/start@otherbot hi',
    'cmd:help:',
    're:foo',
    'substr',
    'fallback:nothing',
  ]);
});

test('callback routing: prefix, colon-prefix, regex and function predicates', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  const log: string[] = [];

  bot.callback('menu', (ctx) => {
    log.push(`menu:rest=${ctx.callback_rest}:parts=${ctx.callback_parts.join('|')}`);
  });
  bot.callback('wizard:', (ctx) => {
    log.push(`wizard:rest=${ctx.callback_rest}`);
  });
  bot.callback(/^re:(.+)$/, (ctx) => {
    log.push(`re:${ctx.callback_match?.[1]}`);
  });
  bot.callback((data) => data.startsWith('fn:'), (ctx) => {
    log.push(`fn:${ctx.data}`);
  });
  bot.otherwise((ctx) => {
    log.push(`fallback:${ctx.data ?? ctx.text ?? ctx.type}`);
  });

  await bot.dispatch('callback_query', callback_query({ data: 'menu' }));
  await bot.dispatch('callback_query', callback_query({ data: 'menu:open:42' }));
  await bot.dispatch('callback_query', callback_query({ data: 'menu2:x' }));
  await bot.dispatch('callback_query', callback_query({ data: 'wizard:step2' }));
  await bot.dispatch('callback_query', callback_query({ data: 're:abc' }));
  await bot.dispatch('callback_query', callback_query({ data: 'fn:1' }));
  await bot.dispatch('callback_query', callback_query({ data: undefined }));

  assert.deepEqual(log, [
    'menu:rest=:parts=',
    'menu:rest=open:42:parts=open|42',
    'fallback:menu2:x',
    'wizard:rest=step2',
    're:abc',
    'fn:fn:1',
    'fallback:callback_query',
  ]);
});

test('on() supports single types, arrays, and wildcard; payload types reach context', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  const types: string[] = [];
  let query_id: string | undefined;

  bot.on(['message', 'edited_message'], (ctx) => {
    types.push(ctx.type);
  });
  bot.on('inline_query', (ctx) => {
    query_id = ctx.payload.id;
  });

  await bot.dispatch('message', message());
  await bot.dispatch('edited_message', message());
  await bot.dispatch('callback_query', callback_query());
  await bot.dispatch('inline_query', inline_query({ id: 'iq-9' }));

  assert.deepEqual(types, ['message', 'edited_message']);
  assert.equal(query_id, 'iq-9');
});

test('filter() layers take arbitrary predicates', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  const log: string[] = [];
  bot.filter((ctx) => ctx.text?.includes('42') === true, () => {
    log.push('answer');
  });
  await bot.dispatch('message', message({ text: 'meaning of 42' }));
  await bot.dispatch('message', message({ text: 'nothing' }));
  assert.deepEqual(log, ['answer']);
});

test('handler(type) builds a tgcloud default export and forwards ctx.update', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  let seen_update_id: number | undefined;
  bot.on('message', (ctx) => {
    seen_update_id = ctx.update?.update_id;
  });

  const tg_handler = bot.handler('message');
  const result = await tg_handler(message({ text: 'x' }), { update: update({ update_id: 77 }) });
  assert.equal(result, true);
  assert.equal(seen_update_id, 77);
});

test('errors go to bot.catch and dispatch resolves true', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  let caught: unknown;
  let caught_chat: number | undefined;
  bot.on('message', () => {
    throw new Error('boom');
  });
  bot.catch((err, ctx) => {
    caught = err;
    caught_chat = ctx.chat_id;
  });

  const handled = await bot.dispatch('message', message({ chat: { id: 9, type: 'private' }, text: 'x' }));
  assert.equal(handled, true);
  assert.equal((caught as Error).message, 'boom');
  assert.equal(caught_chat, 9);
});

test('dispatch returns false when nothing matches and no fallback exists', async () => {
  const h = make_runtime();
  const bot = new Bot({ runtime: h.runtime });
  bot.command('only', () => {});
  assert.equal(await bot.dispatch('message', message({ text: 'nope' })), false);
});
