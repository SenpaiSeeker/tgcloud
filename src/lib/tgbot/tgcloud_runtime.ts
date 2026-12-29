import {
  api,
  kv,
  cache,
  tasks,
  fetch,
  InputFile,
  BotApiError,
  CacheError,
  KvError,
  TaskError,
  EndpointError,
} from 'sdk';
import type { Runtime, KeyValueStore, TasksClient, FetchLike } from './runtime.ts';

export { InputFile, BotApiError, CacheError, KvError, TaskError, EndpointError };

/** Binds the platform SDK (`import ... from 'sdk'`) to the library's Runtime shape. */
export function create_tgcloud_runtime(): Runtime {
  return {
    api,
    kv: kv as KeyValueStore,
    cache: cache as KeyValueStore,
    tasks: tasks as TasksClient,
    fetch: fetch as FetchLike,
    now: () => Math.floor(Date.now() / 1000),
  };
}
