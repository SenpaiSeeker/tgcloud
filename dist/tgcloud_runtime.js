import { api, kv, cache, tasks, fetch, InputFile, BotApiError, CacheError, KvError, TaskError, EndpointError, } from 'sdk';
export { InputFile, BotApiError, CacheError, KvError, TaskError, EndpointError };
/** Binds the platform SDK (`import ... from 'sdk'`) to the library's Runtime shape. */
export function create_tgcloud_runtime() {
    return {
        api,
        kv: kv,
        cache: cache,
        tasks: tasks,
        fetch: fetch,
        now: () => Math.floor(Date.now() / 1000),
    };
}
