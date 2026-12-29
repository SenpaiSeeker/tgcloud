import type { Context } from './context.ts';
import type { Handler, Middleware } from './types.ts';
import { storage_key } from './keys.ts';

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
export function rate_limit(options: RateLimitOptions): Middleware<any> {
  if (!Number.isInteger(options.limit) || options.limit < 1) throw new RangeError('limit must be a positive integer');
  if (!Number.isInteger(options.window) || options.window < 1 || options.window > 2_592_000) {
    throw new RangeError('window must be an integer between 1 and 2592000 seconds');
  }
  const store_kind = options.storage ?? 'cache';
  const scope = options.scope ?? 'user';
  const prefix = options.prefix ?? 'default';

  return async (ctx, next) => {
    let part: string | number | undefined;
    if (options.key) part = options.key(ctx);
    else if (scope === 'global') part = 'global';
    else if (scope === 'chat') part = ctx.chat_id ?? 'chat';
    else part = ctx.user_id ?? ctx.chat_id ?? 'user';

    const key = storage_key('rl', prefix, part);
    const count = (await ctx.runtime[store_kind].incr(key, 1, { ttl: options.window })) ?? 1;
    if (count > options.limit) {
      const limited = options.on_limited;
      if (typeof limited === 'string') {
        if (ctx.chat_id !== undefined) await ctx.reply(limited);
      } else if (typeof limited === 'function') {
        await limited(ctx, next);
      }
      return;
    }
    await next();
  };
}
