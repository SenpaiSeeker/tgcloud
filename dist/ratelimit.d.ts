import type { Context } from './context.js';
import type { Handler, Middleware } from './types.js';
export interface RateLimitOptions {
    /** Max hits allowed inside the window. */
    limit: number;
    /** Window length in seconds (1 - 2,592,000). */
    window: number;
    /** Namespace for the counter key. Default `default`. */
    prefix?: string;
    /** `cache` (default, fast, evictable) or `kv` (durable). */
    storage?: 'cache' | 'kv';
    /** What identifies the caller. Default `user`. */
    scope?: 'user' | 'chat' | 'global';
    /** Custom key part; overrides `scope`. */
    key?: (ctx: Context<any>) => string | number | undefined;
    /** Called when the limit is exceeded: a reply text or a handler. Silent by default. */
    on_limited?: string | Handler<any>;
}
/**
 * Fixed-window rate limiter on tgcloud's atomic `incr`. Counts on the first hit
 * of a window; the ttl is set when the key is created (cache/kv semantics).
 */
export declare function rate_limit(options: RateLimitOptions): Middleware<any>;
