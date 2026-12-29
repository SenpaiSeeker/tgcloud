import { Context } from './context.js';
const MESSAGE_TYPES = new Set(['message', 'business_message']);
const MESSAGE_TYPES_EDITED = new Set([
    'message',
    'edited_message',
    'business_message',
    'edited_business_message',
]);
/**
 * Router + middleware chain tuned for tgcloud's per-update-type handlers.
 *
 * Layers are tried in registration order. A layer whose matcher passes runs its
 * function; the chain continues only if that function calls `next()`. That makes
 * handlers terminal by default and middleware able to wrap/branch around them.
 */
export class Bot {
    runtime;
    username;
    layers = [];
    fallback_layers = [];
    error_handler;
    constructor(options) {
        this.runtime = options.runtime;
        this.username = options.username?.replace(/^@/, '').toLowerCase();
        this.error_handler = options.on_error;
    }
    /** Global middleware, matching every update type. Call `next()` to continue. */
    use(...middlewares) {
        for (const fn of middlewares)
            this.layers.push({ match: () => true, fn });
        return this;
    }
    on(type, handler) {
        const wanted = type === '*' ? undefined : new Set(typeof type === 'string' ? [type] : [...type]);
        this.layers.push({
            match: (ctx) => wanted === undefined || wanted.has(ctx.type),
            fn: handler,
        });
        return this;
    }
    /** `/command` handler. Matches `message` (and `business_message`); pass `include_edited` for edited messages. */
    command(names, handler, options = {}) {
        const list = typeof names === 'string' ? [names] : [...names];
        const wanted = new Set(list.map((n) => n.replace(/^\//, '').toLowerCase()));
        const types = options.include_edited ? MESSAGE_TYPES_EDITED : MESSAGE_TYPES;
        this.layers.push({
            match: (ctx) => {
                if (!types.has(ctx.type) || !ctx.command || !wanted.has(ctx.command.name))
                    return false;
                if (this.username && ctx.command.mention && ctx.command.mention !== this.username)
                    return false;
                return true;
            },
            fn: handler,
        });
        return this;
    }
    /** Text match on message updates. String = case-sensitive substring; RegExp stores the match in `ctx.hears_match`. */
    hears(pattern, handler) {
        this.layers.push({
            match: (ctx) => {
                if (!MESSAGE_TYPES.has(ctx.type))
                    return false;
                const text = ctx.text;
                if (text === undefined)
                    return false;
                if (typeof pattern === 'string')
                    return text.includes(pattern);
                pattern.lastIndex = 0;
                const match = pattern.exec(text);
                if (!match)
                    return false;
                ctx.state.hears_match = match;
                return true;
            },
            fn: handler,
        });
        return this;
    }
    /**
     * Callback query handler.
     * - string prefix: `foo` matches `foo` and `foo:...`; `foo:` matches anything starting with `foo:`.
     *   The remainder is in `ctx.callback_rest`, split/decoded parts in `ctx.callback_parts`.
     * - RegExp: matched against `data`; exec result in `ctx.callback_match`.
     * - function: custom `(data, ctx) => boolean` predicate.
     */
    callback(pattern, handler) {
        this.layers.push({
            match: (ctx) => {
                if (ctx.type !== 'callback_query')
                    return false;
                const data = ctx.data;
                if (data === undefined)
                    return false;
                if (typeof pattern === 'string') {
                    let rest;
                    if (data === pattern)
                        rest = '';
                    else if (pattern.endsWith(':') && data.startsWith(pattern))
                        rest = data.slice(pattern.length);
                    else if (!pattern.endsWith(':') && data.startsWith(`${pattern}:`))
                        rest = data.slice(pattern.length + 1);
                    if (rest === undefined)
                        return false;
                    ctx.state.callback_rest = rest;
                    return true;
                }
                if (pattern instanceof RegExp) {
                    pattern.lastIndex = 0;
                    const match = pattern.exec(data);
                    if (!match)
                        return false;
                    ctx.state.callback_match = match;
                    return true;
                }
                return pattern(data, ctx);
            },
            fn: handler,
        });
        return this;
    }
    /** Generic predicate layer: runs `handler` when `predicate(ctx)` is truthy. */
    filter(predicate, handler) {
        this.layers.push({ match: predicate, fn: handler });
        return this;
    }
    /** Runs when no other layer matched (and every matching middleware passed through). */
    otherwise(handler) {
        this.fallback_layers.push({ match: () => true, fn: handler });
        return this;
    }
    /** Sets the error handler invoked when a layer throws. */
    catch(handler) {
        this.error_handler = handler;
        return this;
    }
    /** Builds a tgcloud handler module default export for `handlers/<type>.js`. */
    handler(type) {
        return async (payload, tg_ctx) => {
            return this.dispatch(type, payload, tg_ctx);
        };
    }
    /** Runs the middleware chain for one update. Returns true if some layer handled it. */
    async dispatch(type, payload, tg_ctx) {
        const ctx = new Context({
            type,
            payload,
            runtime: this.runtime,
            update: tg_ctx?.update,
            tg_ctx,
        });
        try {
            return await this.run(ctx, 0, this.all_layers());
        }
        catch (err) {
            await this.report_error(err, ctx);
            return true;
        }
    }
    all_layers() {
        return this.fallback_layers.length ? [...this.layers, ...this.fallback_layers] : this.layers;
    }
    async run(ctx, start, layers) {
        for (let i = start; i < layers.length; i++) {
            const layer = layers[i];
            if (!layer)
                continue;
            if (!(await layer.match(ctx)))
                continue;
            let next_promise;
            const next = () => {
                if (next_promise === undefined)
                    next_promise = this.run(ctx, i + 1, layers);
                return next_promise;
            };
            await layer.fn(ctx, next);
            if (next_promise !== undefined)
                return await next_promise;
            return true;
        }
        return false;
    }
    async report_error(err, ctx) {
        try {
            if (this.error_handler) {
                await this.error_handler(err, ctx);
                return;
            }
            console.error('[tgcloud-bot] handler error:', err);
        }
        catch (nested) {
            console.error('[tgcloud-bot] error handler failed:', nested, 'original:', err);
        }
    }
}
