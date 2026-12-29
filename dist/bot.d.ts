import type { CallbackQuery, Message } from './telegram/types.generated.js';
import { Context } from './context.js';
import type { Runtime } from './runtime.js';
import type { Handler, Middleware, Predicate, TgDefaultHandler, TgHandlerContext, UpdatePayloads, UpdateType } from './types.js';
export interface BotOptions {
    runtime: Runtime;
    /** Bot username without `@`. When set, `/cmd@otherbot` is ignored. */
    username?: string;
    /** Called when a handler throws. Default: `console.error`. */
    on_error?: (err: unknown, ctx: Context<any>) => unknown;
}
type MessageHandler = Handler<Message>;
type CallbackHandler = Handler<CallbackQuery>;
type CallbackPattern = string | RegExp | ((data: string, ctx: Context<CallbackQuery>) => boolean);
/**
 * Router + middleware chain tuned for tgcloud's per-update-type handlers.
 *
 * Layers are tried in registration order. A layer whose matcher passes runs its
 * function; the chain continues only if that function calls `next()`. That makes
 * handlers terminal by default and middleware able to wrap/branch around them.
 */
export declare class Bot {
    readonly runtime: Runtime;
    readonly username?: string;
    private readonly layers;
    private readonly fallback_layers;
    private error_handler?;
    constructor(options: BotOptions);
    /** Global middleware, matching every update type. Call `next()` to continue. */
    use(...middlewares: Middleware<any>[]): this;
    /** Registers a handler for one update type (or several). */
    on<T extends UpdateType>(type: T, handler: Handler<UpdatePayloads[T]>): this;
    on<T extends UpdateType>(types: readonly T[], handler: Handler<UpdatePayloads[T]>): this;
    on(type: '*', handler: Handler<any>): this;
    /** `/command` handler. Matches `message` (and `business_message`); pass `include_edited` for edited messages. */
    command(names: string | readonly string[], handler: MessageHandler, options?: {
        include_edited?: boolean;
    }): this;
    /** Text match on message updates. String = case-sensitive substring; RegExp stores the match in `ctx.hears_match`. */
    hears(pattern: string | RegExp, handler: MessageHandler): this;
    /**
     * Callback query handler.
     * - string prefix: `foo` matches `foo` and `foo:...`; `foo:` matches anything starting with `foo:`.
     *   The remainder is in `ctx.callback_rest`, split/decoded parts in `ctx.callback_parts`.
     * - RegExp: matched against `data`; exec result in `ctx.callback_match`.
     * - function: custom `(data, ctx) => boolean` predicate.
     */
    callback(pattern: CallbackPattern, handler: CallbackHandler): this;
    /** Generic predicate layer: runs `handler` when `predicate(ctx)` is truthy. */
    filter(predicate: Predicate<any>, handler: Handler<any>): this;
    /** Runs when no other layer matched (and every matching middleware passed through). */
    otherwise(handler: Handler<any>): this;
    /** Sets the error handler invoked when a layer throws. */
    catch(handler: (err: unknown, ctx: Context<any>) => unknown): this;
    /** Builds a tgcloud handler module default export for `handlers/<type>.js`. */
    handler<T extends UpdateType>(type: T): TgDefaultHandler<UpdatePayloads[T]>;
    /** Runs the middleware chain for one update. Returns true if some layer handled it. */
    dispatch<T extends UpdateType>(type: T, payload: UpdatePayloads[T], tg_ctx?: TgHandlerContext): Promise<boolean>;
    private all_layers;
    private run;
    private report_error;
}
export {};
