import { storage_key } from './keys.js';
/**
 * Fixed-window rate limiter on tgcloud's atomic `incr`. Counts on the first hit
 * of a window; the ttl is set when the key is created (cache/kv semantics).
 */
export function rate_limit(options) {
    if (!Number.isInteger(options.limit) || options.limit < 1)
        throw new RangeError('limit must be a positive integer');
    if (!Number.isInteger(options.window) || options.window < 1 || options.window > 2_592_000) {
        throw new RangeError('window must be an integer between 1 and 2592000 seconds');
    }
    const store_kind = options.storage ?? 'cache';
    const scope = options.scope ?? 'user';
    const prefix = options.prefix ?? 'default';
    return async (ctx, next) => {
        let part;
        if (options.key)
            part = options.key(ctx);
        else if (scope === 'global')
            part = 'global';
        else if (scope === 'chat')
            part = ctx.chat_id ?? 'chat';
        else
            part = ctx.user_id ?? ctx.chat_id ?? 'user';
        const key = storage_key('rl', prefix, part);
        const count = (await ctx.runtime[store_kind].incr(key, 1, { ttl: options.window })) ?? 1;
        if (count > options.limit) {
            const limited = options.on_limited;
            if (typeof limited === 'string') {
                if (ctx.chat_id !== undefined)
                    await ctx.reply(limited);
            }
            else if (typeof limited === 'function') {
                await limited(ctx, next);
            }
            return;
        }
        await next();
    };
}
