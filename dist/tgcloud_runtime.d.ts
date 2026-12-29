import { InputFile, BotApiError, CacheError, KvError, TaskError, EndpointError } from 'sdk';
import type { Runtime } from './runtime.js';
export { InputFile, BotApiError, CacheError, KvError, TaskError, EndpointError };
/** Binds the platform SDK (`import ... from 'sdk'`) to the library's Runtime shape. */
export declare function create_tgcloud_runtime(): Runtime;
