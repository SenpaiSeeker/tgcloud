import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  error_message,
  get_migrate_to_chat_id,
  get_retry_after,
  is_blocked_by_user,
  is_bot_api_error,
  is_flood_wait,
  safe_call,
  with_retries,
} from '../src/lib/tgbot/errors.ts';
import {
  chat_id_is,
  chat_type,
  command_is,
  from_user,
  has_photo,
  has_text,
  is_bot_command,
  is_channel,
  is_chat_admin,
  is_forwarded,
  is_group,
  is_private,
  is_reply,
  text_matches,
} from '../src/lib/tgbot/filters.ts';
import { Context } from '../src/lib/tgbot/context.ts';
import { TgError } from '../src/lib/tgbot/types.ts';
import {
  define_endpoint,
  define_handler,
  define_task,
  reschedule,
  task_meta,
} from '../src/lib/tgbot/entry.ts';
import { create_bot } from '../src/lib/tgbot/tgcloud.ts';
import { BotApiError } from './mock_sdk.ts';
import { callback_query, chat, make_runtime, message, user } from './helpers.ts';

function api_error(code: number, description: string, parameters?: Record<string, unknown>) {
  return Object.assign(new Error(description), { code, description, parameters });
}

test('errors: classification helpers', () => {
  const flood = api_error(429, 'Too Many Requests: retry after 7', { retry_after: 7 });
  const blocked = api_error(403, 'Forbidden: bot was blocked by the user');
  const migrate = api_error(400, 'Bad Request: group chat was upgraded', { migrate_to_chat_id: -1009 });
  const sdk_err = new BotApiError(429, 'Too Many Requests: retry after 3', 'sendMessage', { retry_after: 3 });

  assert.equal(is_bot_api_error(flood), true);
  assert.equal(is_bot_api_error(sdk_err), true);
  assert.equal(is_bot_api_error(new Error('plain')), false);
  assert.equal(is_bot_api_error(null), false);
  assert.equal(is_bot_api_error('429'), false);

  assert.equal(get_retry_after(flood), 7);
  assert.equal(get_retry_after(sdk_err), 3);
  assert.equal(get_retry_after(blocked), null);
  assert.equal(is_flood_wait(flood), true);
  assert.equal(is_flood_wait(api_error(429, 'Too Many Requests')), false);
  assert.equal(is_flood_wait(blocked), false);

  assert.equal(is_blocked_by_user(blocked), true);
  assert.equal(is_blocked_by_user(api_error(403, 'Forbidden: user is deactivated')), true);
  assert.equal(is_blocked_by_user(api_error(400, 'Bad Request')), false);

  assert.equal(get_migrate_to_chat_id(migrate), -1009);
  assert.equal(get_migrate_to_chat_id(blocked), null);
});

test('errors: error_message, safe_call, with_retries', async () => {
  assert.equal(error_message(new Error('boom')), 'boom');
  assert.equal(error_message('text'), 'text');
  assert.equal(error_message({ a: 1 }), '{"a":1}');
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.equal(typeof error_message(circular), 'string');

  assert.deepEqual(await safe_call(async () => 5), { ok: true, value: 5 });
  const failed = await safe_call(async () => {
    throw new Error('nope');
  });
  assert.equal(failed.ok, false);

  let attempts = 0;
  const value = await with_retries(async () => {
    attempts++;
    if (attempts < 3) throw api_error(502, 'Bad Gateway');
    return 'ok';
  });
  assert.equal(value, 'ok');
  assert.equal(attempts, 3);

  attempts = 0;
  await assert.rejects(
    () =>
      with_retries(async () => {
        attempts++;
        throw api_error(500, 'Internal');
      }, { attempts: 2 }),
    /Internal/,
  );
  assert.equal(attempts, 2);

  attempts = 0;
  await assert.rejects(
    () =>
      with_retries(async () => {
        attempts++;
        throw api_error(400, 'Bad Request');
      }),
    /Bad Request/,
  );
  assert.equal(attempts, 1, '4xx is not retried');
});

function ctx_of(payload: any, type: any = 'message', h = make_runtime()) {
  return { ctx: new Context({ type, payload, runtime: h.runtime }), h };
}

test('filters: chat/user/content predicates', () => {
  const { ctx: private_ctx } = ctx_of(message({ text: '/go arg', chat: chat({ id: 1, type: 'private' }) }));
  assert.equal(is_private(private_ctx), true);
  assert.equal(is_group(private_ctx), false);
  assert.equal(is_channel(private_ctx), false);
  assert.equal(chat_type('private', 'group')(private_ctx), true);
  assert.equal(chat_type('supergroup')(private_ctx), false);
  assert.equal(from_user(100)(private_ctx), true);
  assert.equal(from_user(101)(private_ctx), false);
  assert.equal(chat_id_is(1)(private_ctx), true);
  assert.equal(has_text(private_ctx), true);
  assert.equal(has_photo(private_ctx), false);
  assert.equal(is_reply(private_ctx), false);
  assert.equal(is_forwarded(private_ctx), false);
  assert.equal(is_bot_command(private_ctx), true);
  assert.equal(command_is('go')(private_ctx), true);
  assert.equal(command_is('/GO', 'other')(private_ctx), true);
  assert.equal(command_is('stop')(private_ctx), false);

  const { ctx: group_ctx } = ctx_of(
    message({
      chat: chat({ id: -100, type: 'supergroup' }),
      text: 'hello world',
      photo: [{ file_id: 'f', file_unique_id: 'u', width: 1, height: 1 }],
      reply_to_message: message(),
      forward_origin: { type: 'user', date: 1, sender_user: user() } as any,
    }),
  );
  assert.equal(is_group(group_ctx), true);
  assert.equal(is_channel(group_ctx), false);
  assert.equal(has_photo(group_ctx), true);
  assert.equal(is_reply(group_ctx), true);
  assert.equal(is_forwarded(group_ctx), true);
  assert.equal(is_bot_command(group_ctx), false);
  assert.equal(has_text(group_ctx), true);

  const { ctx: channel_ctx } = ctx_of(message({ chat: chat({ id: -2, type: 'channel' }), text: undefined }));
  assert.equal(is_channel(channel_ctx), true);
  assert.equal(has_text(channel_ctx), false);
});

test('filters: text_matches stores regex matches and is_chat_admin calls the API', async () => {
  const { ctx } = ctx_of(message({ text: 'order #123 ready' }));
  assert.equal(text_matches('ready')(ctx), true);
  assert.equal(text_matches('pending')(ctx), false);
  assert.equal(text_matches(/order #(\d+)/)(ctx), true);
  assert.equal(ctx.hears_match?.[1], '123');

  const h = make_runtime({ getChatMember: () => ({ status: 'administrator' }) });
  const admin = ctx_of(message(), 'message', h).ctx;
  assert.equal(await is_chat_admin()(admin), true);
  assert.deepEqual(h.calls[0], { method: 'getChatMember', params: { chat_id: 100, user_id: 100 } });

  h.calls.length = 0;
  assert.equal(await is_chat_admin(-5)(admin), true);
  assert.equal(h.calls[0]?.params.chat_id, -5);

  const failing = make_runtime({
    getChatMember: () => {
      throw api_error(400, 'Bad Request');
    },
  });
  assert.equal(await is_chat_admin()(ctx_of(message(), 'message', failing).ctx), false);
});

test('entry: define_handler/task/endpoint, task_meta and reschedule', async () => {
  const handler = define_handler((payload: { x: number }, ctx) => payload.x + (ctx.update ? 1 : 0));
  assert.equal(await handler({ x: 1 }, { update: { update_id: 1 } }), 2);

  const task = define_task((input: { n: number }) => input.n * 2);
  assert.equal(await task({ n: 4 }, {}), 8);

  const endpoint = define_endpoint((input: { name: string }, ctx) => ({
    name: input.name,
    user: ctx.initData?.user?.id ?? null,
  }));
  assert.deepEqual(await endpoint({ name: 'a' }, { initData: { user: user({ id: 9 }) } }), { name: 'a', user: 9 });

  const meta = { name: 'remind', enqueued_at: 1, run_at: 2 };
  assert.equal(task_meta({ task: meta }), meta);

  const h = make_runtime();
  await reschedule(h.runtime, { task: meta }, { chat_id: 5 }, { delay: 60 });
  assert.deepEqual(h.tasks, [{ name: 'remind', input: { chat_id: 5 }, options: { delay: 60 } }]);
  await reschedule(h.runtime, { task: meta }, { chat_id: 6 });
  assert.deepEqual(h.tasks[1], { name: 'remind', input: { chat_id: 6 }, options: {} });

  await assert.rejects(
    () => reschedule(h.runtime, {}, {}),
    (err: unknown) => err instanceof TgError && err.code === 'NO_TASK',
  );
  await assert.rejects(
    () => reschedule({ ...h.runtime, tasks: undefined }, { task: meta }, {}),
    (err: unknown) => err instanceof TgError && err.code === 'NO_TASKS',
  );
});

test('create_bot wires the live sdk runtime', () => {
  const bot = create_bot();
  assert.ok(bot.runtime.api);
  assert.ok(bot.runtime.kv);
  assert.ok(bot.runtime.cache);
  assert.ok(bot.runtime.tasks);
  assert.equal(typeof bot.runtime.now(), 'number');
});
