import { test } from 'node:test';
import assert from 'node:assert/strict';
import { is_valid_storage_key, storage_key, safe_key_part, fnv1a_hex } from '../src/lib/tgbot/keys.ts';
import { SessionStore, session_store } from '../src/lib/tgbot/session.ts';
import { MemoryStore } from './mock_sdk.ts';

test('fnv1a_hex is stable', () => {
  assert.equal(fnv1a_hex('hello'), fnv1a_hex('hello'));
  assert.match(fnv1a_hex('hello'), /^[0-9a-f]{8}$/);
  assert.notEqual(fnv1a_hex('hello'), fnv1a_hex('hello!'));
});

test('storage_key produces valid, bounded keys for arbitrary parts', () => {
  const key = storage_key('rl', 'my prefix', 'user:42', 'a/b?c=d');
  assert.ok(is_valid_storage_key(key), key);
  assert.ok(key.length <= 128);
  assert.equal(key, storage_key('rl', 'my prefix', 'user:42', 'a/b?c=d'));

  const long = storage_key('prefix', 'x'.repeat(500), 'y'.repeat(500));
  assert.ok(is_valid_storage_key(long));
  assert.ok(long.length <= 128);

  assert.equal(safe_key_part(''), '_');
  assert.equal(safe_key_part('abc_123'), 'abc_123');
  assert.ok(!safe_key_part('héllo wörld').includes(' '));
  assert.equal(is_valid_storage_key(''), false);
  assert.equal(is_valid_storage_key('has space'), false);
  assert.equal(is_valid_storage_key('a'.repeat(129)), false);
});

test('SessionStore get/set/peek/update/patch/clear', async () => {
  const store = new MemoryStore();
  const session = new SessionStore<{ count: number; name?: string }>(store, 'sess:test', {
    default: () => ({ count: 0 }),
  });

  assert.equal(await session.peek(), null);
  assert.equal(await session.has(), false);
  assert.deepEqual(await session.get(), { count: 0 });
  assert.equal(await session.peek(), null, 'default factory does not write');

  await session.set({ count: 5 });
  assert.deepEqual(await session.get(), { count: 5 });
  assert.equal(await session.has(), true);

  const updated = await session.update((draft) => {
    draft.count += 1;
  });
  assert.deepEqual(updated, { count: 6 });
  assert.deepEqual(await session.get(), { count: 6 });

  const replaced = await session.update(() => ({ count: 100, name: 'x' }));
  assert.deepEqual(replaced, { count: 100, name: 'x' });

  const patched = await session.patch({ name: 'Ann' });
  assert.deepEqual(patched, { count: 100, name: 'Ann' });

  assert.equal(await session.clear(), true);
  assert.equal(await session.clear(), false);
  assert.equal(await session.peek(), null);
});

test('SessionStore passes ttl on every write', async () => {
  const store = new MemoryStore();
  const session = new SessionStore<{ a: number }>(store, 'k', { ttl: 120, default: () => ({ a: 0 }) });
  await session.update((d) => {
    d.a = 1;
  });
  assert.deepEqual(store.set_log.at(-1), { key: 'k', options: { ttl: 120 } });
  await session.set({ a: 2 });
  assert.deepEqual(store.set_log.at(-1), { key: 'k', options: { ttl: 120 } });
});

test('session_store scopes by chat/user and sanitizes names', () => {
  const store = new MemoryStore();
  const runtime = { kv: store, cache: new MemoryStore() };
  const subject = { runtime, chat_id: -100123, user_id: 42 };

  const chat_user = session_store(subject, { name: 'prefs' });
  const chat_only = session_store(subject, { name: 'prefs', scope: 'chat' });
  const user_only = session_store(subject, { name: 'prefs', scope: 'user' });
  const cached = session_store(subject, { name: 'prefs', storage: 'cache' });

  assert.notEqual(chat_user.key, chat_only.key);
  assert.notEqual(chat_user.key, user_only.key);
  assert.ok(is_valid_storage_key(chat_user.key));
  assert.ok(chat_user.key.includes('prefs'));
  assert.ok(chat_user.key.includes('-100123'));
  assert.ok(chat_user.key.includes('42'));
  assert.equal(cached.key, chat_user.key);

  const weird = session_store(subject, { name: 'my weird/name?' });
  assert.ok(is_valid_storage_key(weird.key));

  const no_ids = session_store({ runtime }, { name: 'x' });
  assert.ok(is_valid_storage_key(no_ids.key));
});
