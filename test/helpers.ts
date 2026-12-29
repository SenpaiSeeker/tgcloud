import { MemoryStore, __calls, __reset_mock, __stub, api, type MockApiCall, type MockTaskEnqueue } from './mock_sdk.ts';
import type { Runtime } from '../src/lib/tgbot/runtime.ts';
import type {
  CallbackQuery,
  Chat,
  InlineQuery,
  Message,
  Update,
  User,
} from '../src/lib/tgbot/telegram/types_generated.ts';

export function user(overrides: Partial<User> = {}): User {
  return { id: 100, is_bot: false, first_name: 'Ann', username: 'ann', ...overrides };
}

export function chat(overrides: Partial<Chat> = {}): Chat {
  return { id: 100, type: 'private', ...overrides };
}

export function message(overrides: Partial<Message> = {}): Message {
  return { message_id: 1, date: 1767000000, chat: chat(), from: user(), text: 'hello', ...overrides };
}

export function callback_query(overrides: Partial<CallbackQuery> = {}): CallbackQuery {
  return {
    id: 'cb-1',
    from: user(),
    chat_instance: 'ci-1',
    data: 'menu',
    message: message({ message_id: 10, text: undefined }),
    ...overrides,
  };
}

export function inline_query(overrides: Partial<InlineQuery> = {}): InlineQuery {
  return { id: 'iq-1', from: user(), query: 'hello', offset: '', ...overrides };
}

export function update(overrides: Partial<Update> = {}): Update {
  return { update_id: 1, ...overrides };
}

export interface TestHarness {
  runtime: Runtime;
  calls: MockApiCall[];
  kv: MemoryStore;
  cache: MemoryStore;
  tasks: MockTaskEnqueue[];
}

export function make_runtime(stubs: Record<string, (params: any) => unknown> = {}): TestHarness {
  __reset_mock();
  for (const [method, handler] of Object.entries(stubs)) __stub(method, handler);
  const kv = new MemoryStore();
  const cache = new MemoryStore();
  const tasks: MockTaskEnqueue[] = [];
  const runtime: Runtime = {
    api,
    kv,
    cache,
    tasks: {
      async enqueue(name, input, options) {
        tasks.push({ name, input, options });
      },
    },
    now: () => 1767000000,
  };
  return { runtime, calls: __calls, kv, cache, tasks };
}

export function calls_of(calls: MockApiCall[], method: string): MockApiCall[] {
  return calls.filter((c) => c.method === method);
}
