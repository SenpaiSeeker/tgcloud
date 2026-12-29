// In-memory stand-in for the tgcloud `sdk` module, used by the test suite.
// Mirrors the subset of the platform SDK that the library touches.

export interface MockApiCall {
  method: string;
  params: any;
}

export interface MockTaskEnqueue {
  name: string;
  input?: unknown;
  options?: unknown;
}

export const __calls: MockApiCall[] = [];
export const __tasks: MockTaskEnqueue[] = [];
export const __stubs = new Map<string, (params: any) => unknown>();

export function __stub(method: string, handler: (params: any) => unknown): void {
  __stubs.set(method, handler);
}

export class MemoryStore {
  map = new Map<string, unknown>();
  set_log: Array<{ key: string; options?: { ttl?: number } }> = [];
  incr_log: Array<{ key: string; delta: number; options?: { ttl?: number; create?: boolean } }> = [];

  reset(): void {
    this.map.clear();
    this.set_log.length = 0;
    this.incr_log.length = 0;
  }

  async get<T = unknown>(key: string, _options?: unknown): Promise<T | null> {
    if (!this.map.has(key)) return null;
    return structuredClone(this.map.get(key)) as T;
  }

  async getMany<T = unknown>(keys: string[], _options?: unknown): Promise<Array<T | null>> {
    const out: Array<T | null> = [];
    for (const key of keys) out.push(await this.get<T>(key));
    return out;
  }

  async set(key: string, value: unknown, options?: { ttl?: number }): Promise<void> {
    this.set_log.push({ key, options });
    this.map.set(key, structuredClone(value));
  }

  async add(key: string, value: unknown, options?: { ttl?: number }): Promise<boolean> {
    if (this.map.has(key)) return false;
    await this.set(key, value, options);
    return true;
  }

  async replace(key: string, value: unknown, options?: { ttl?: number }): Promise<boolean> {
    if (!this.map.has(key)) return false;
    await this.set(key, value, options);
    return true;
  }

  async delete(key: string): Promise<boolean> {
    return this.map.delete(key);
  }

  async incr(key: string, delta = 1, options?: { ttl?: number; create?: boolean }): Promise<number | null> {
    this.incr_log.push({ key, delta, options });
    const current = this.map.get(key);
    if (current === undefined && options?.create === false) return null;
    const next = (typeof current === 'number' ? current : 0) + delta;
    this.map.set(key, next);
    return next;
  }

  async decr(key: string, delta = 1): Promise<number | null> {
    const current = this.map.get(key);
    if (typeof current !== 'number') return null;
    const next = current - delta;
    this.map.set(key, next);
    return next;
  }

  async compareAndSwap(
    key: string,
    expected: unknown,
    value: unknown,
    options?: { ttl?: number },
  ): Promise<{ ok: boolean; value: unknown }> {
    const current = this.map.has(key) ? this.map.get(key) : null;
    if (JSON.stringify(current) === JSON.stringify(expected)) {
      await this.set(key, value, options);
      return { ok: true, value };
    }
    return { ok: false, value: current };
  }

  async list(options: { prefix?: string; limit?: number; cursor?: string | null } = {}): Promise<{
    keys: string[];
    cursor: string | null;
  }> {
    const prefix = options.prefix ?? '';
    const keys = [...this.map.keys()].filter((k) => k.startsWith(prefix)).sort();
    return { keys: keys.slice(0, options.limit ?? 100), cursor: null };
  }

  async entries(options: { prefix?: string; limit?: number; cursor?: string | null } = {}): Promise<{
    entries: Array<[string, unknown]>;
    cursor: string | null;
  }> {
    const page = await this.list(options);
    return { entries: page.keys.map((key) => [key, this.map.get(key)]), cursor: page.cursor };
  }
}

export class InputFile {
  readonly bytes: Uint8Array;
  readonly filename: string;
  readonly type?: string;

  constructor(bytes: Uint8Array, filename: string, options: { type?: string } = {}) {
    this.bytes = bytes;
    this.filename = filename;
    this.type = options.type;
  }
}

export class BotApiError extends Error {
  code: number;
  description: string;
  method?: string;
  parameters?: Record<string, unknown>;

  constructor(code: number, description: string, method?: string, parameters?: Record<string, unknown>) {
    super(description);
    this.name = 'BotApiError';
    this.code = code;
    this.description = description;
    this.method = method;
    this.parameters = parameters;
  }
}

export class EndpointError extends Error {
  description: string;
  parameters?: Record<string, unknown>;

  constructor(description: string, parameters?: Record<string, unknown>) {
    super(description);
    this.name = 'EndpointError';
    this.description = description;
    this.parameters = parameters;
  }
}

export class TaskError extends Error {
  type: string;
  description: string;
  parameters?: Record<string, unknown>;

  constructor(type: string, description: string, parameters?: Record<string, unknown>) {
    super(description);
    this.name = 'TaskError';
    this.type = type;
    this.description = description;
    this.parameters = parameters;
  }
}

export class CacheError extends Error {
  type: string;
  parameters?: Record<string, unknown>;

  constructor(type: string, parameters?: Record<string, unknown>) {
    super(type);
    this.name = 'CacheError';
    this.type = type;
    this.parameters = parameters;
  }
}

export class KvError extends Error {
  type: string;
  parameters?: Record<string, unknown>;

  constructor(type: string, parameters?: Record<string, unknown>) {
    super(type);
    this.name = 'KvError';
    this.type = type;
    this.parameters = parameters;
  }
}

export const kv = new MemoryStore();
export const cache = new MemoryStore();

function default_response(method: string, params: any): unknown {
  switch (method) {
    case 'sendMessage':
      return {
        message_id: __calls.length,
        chat: { id: params.chat_id, type: 'private' },
        date: 1767000000,
        text: params.text,
      };
    case 'sendPhoto':
    case 'sendDocument':
    case 'sendVideo':
      return { message_id: __calls.length, chat: { id: params.chat_id, type: 'private' }, date: 1767000000 };
    case 'sendMediaGroup':
      return [{ message_id: __calls.length, chat: { id: params.chat_id, type: 'private' }, date: 1767000000 }];
    case 'sendRichMessage':
      return { message_id: __calls.length, chat: { id: params.chat_id, type: 'private' }, date: 1767000000 };
    case 'editMessageText':
      return {
        message_id: params.message_id ?? 1,
        chat: { id: params.chat_id ?? 1, type: 'private' },
        date: 1767000000,
        text: params.text,
      };
    case 'editMessageReplyMarkup':
      return { message_id: params.message_id ?? 1, chat: { id: params.chat_id ?? 1, type: 'private' }, date: 1767000000 };
    case 'answerCallbackQuery':
    case 'deleteMessage':
    case 'sendChatAction':
    case 'setMessageReaction':
    case 'answerInlineQuery':
      return true;
    case 'getChatMember':
      return { status: 'member' };
    default:
      return true;
  }
}

export const api: any = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      return async (params: any) => {
        __calls.push({ method: prop, params });
        const handler = __stubs.get(prop);
        if (handler) return await handler(params);
        return default_response(prop, params);
      };
    },
  },
);

export const tasks = {
  async enqueue(name: string, input?: unknown, options?: unknown): Promise<void> {
    __tasks.push({ name, input, options });
  },
};

export const fetch = async (): Promise<never> => {
  throw new Error('mock sdk fetch is not stubbed');
};

export const db: any = {};

export function __reset_mock(): void {
  __calls.length = 0;
  __tasks.length = 0;
  __stubs.clear();
  kv.reset();
  cache.reset();
}
