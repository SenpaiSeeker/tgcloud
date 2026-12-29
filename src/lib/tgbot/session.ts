import type { KeyValueStore, Runtime } from './runtime.ts';
import { storage_key } from './keys.ts';

export type SessionScope = 'chat' | 'user' | 'chat_user';
export type SessionStorageKind = 'kv' | 'cache';

export interface SessionOptions<T extends object = Record<string, unknown>> {
  /** Namespace for this session, e.g. `profile` or `wizard`. Default `default`. */
  name?: string;
  /** Seconds until the key expires. kv max 30 days; cache max 30 days. */
  ttl?: number;
  /** Which ids form the key. Default `chat_user`. */
  scope?: SessionScope;
  /** `kv` (durable, default) or `cache` (fast, may be evicted). */
  storage?: SessionStorageKind;
  /** Factory for the initial value when the key is missing. */
  default?: () => T;
}

export class SessionStore<T extends object = Record<string, unknown>> {
  readonly key: string;
  private readonly storage: KeyValueStore;
  private readonly ttl?: number;
  private readonly default_factory?: () => T;

  constructor(storage: KeyValueStore, key: string, options: { ttl?: number; default?: () => T } = {}) {
    this.storage = storage;
    this.key = key;
    this.ttl = options.ttl;
    this.default_factory = options.default;
  }

  async get(): Promise<T> {
    const value = await this.storage.get<T>(this.key);
    if (value === null || value === undefined) {
      return this.default_factory ? this.default_factory() : ({} as T);
    }
    return value;
  }

  /** Raw read: the stored value or null when the key does not exist (no default factory). */
  async peek(): Promise<T | null> {
    return this.storage.get<T>(this.key);
  }

  async has(): Promise<boolean> {
    return (await this.peek()) !== null;
  }

  async set(value: T): Promise<void> {
    await this.storage.set(this.key, value, this.ttl !== undefined ? { ttl: this.ttl } : undefined);
  }

  /** Loads the value, lets `fn` mutate it (or return a replacement), saves it, returns the result. */
  async update(fn: (draft: T) => T | void | Promise<T | void>): Promise<T> {
    const draft = await this.get();
    const result = await fn(draft);
    const next = (result === undefined ? draft : result) as T;
    await this.set(next);
    return next;
  }

  async patch(partial: Partial<T>): Promise<T> {
    return this.update((draft) => {
      Object.assign(draft, partial);
    });
  }

  /** Returns true if a stored key existed. */
  async clear(): Promise<boolean> {
    return this.storage.delete(this.key);
  }
}

export interface SessionSubject {
  runtime: Pick<Runtime, 'kv' | 'cache'>;
  chat_id?: number;
  user_id?: number;
}

export function session_store<T extends object = Record<string, unknown>>(
  subject: SessionSubject,
  options: SessionOptions<T> = {},
): SessionStore<T> {
  const scope = options.scope ?? 'chat_user';
  const kind = options.storage ?? 'kv';
  const name = options.name ?? 'default';

  const ids: Array<number | undefined> = [];
  if (scope === 'chat') ids.push(subject.chat_id ?? subject.user_id);
  else if (scope === 'user') ids.push(subject.user_id ?? subject.chat_id);
  else ids.push(subject.chat_id, subject.user_id);

  const key = storage_key('sess', name, ...ids.map((id) => id ?? 'x'));
  return new SessionStore<T>(subject.runtime[kind], key, { ttl: options.ttl, default: options.default });
}
