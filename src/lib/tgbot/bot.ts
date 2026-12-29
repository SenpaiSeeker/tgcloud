import type { CallbackQuery, Message } from './telegram/types.generated.ts';
import { Context } from './context.ts';
import type { Runtime } from './runtime.ts';
import type {
  Handler,
  Middleware,
  Next,
  Predicate,
  TgDefaultHandler,
  TgHandlerContext,
  UpdatePayloads,
  UpdateType,
} from './types.ts';

export interface BotOptions {
  runtime: Runtime;
  /** Bot username without `@`. When set, `/cmd@otherbot` is ignored. */
  username?: string;
  /** Called when a handler throws. Default: `console.error`. */
  on_error?: (err: unknown, ctx: Context<any>) => unknown;
}

interface Layer {
  match: (ctx: Context<any>) => boolean | Promise<boolean>;
  fn: Middleware<any>;
}

type MessageHandler = Handler<Message>;
type CallbackHandler = Handler<CallbackQuery>;
type CallbackPattern = string | RegExp | ((data: string, ctx: Context<CallbackQuery>) => boolean);

const MESSAGE_TYPES = new Set<string>(['message', 'business_message']);
const MESSAGE_TYPES_EDITED = new Set<string>([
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
  readonly runtime: Runtime;
  readonly username?: string;
  private readonly layers: Layer[] = [];
  private readonly fallback_layers: Layer[] = [];
  private error_handler?: (err: unknown, ctx: Context<any>) => unknown;

  constructor(options: BotOptions) {
    this.runtime = options.runtime;
    this.username = options.username?.replace(/^@/, '').toLowerCase();
    this.error_handler = options.on_error;
  }

  /** Global middleware, matching every update type. Call `next()` to continue. */
  use(...middlewares: Middleware<any>[]): this {
    for (const fn of middlewares) this.layers.push({ match: () => true, fn });
    return this;
  }

  /** Registers a handler for one update type (or several). */
  on<T extends UpdateType>(type: T, handler: Handler<UpdatePayloads[T]>): this;
  on<T extends UpdateType>(types: readonly T[], handler: Handler<UpdatePayloads[T]>): this;
  on(type: '*', handler: Handler<any>): this;
  on(type: UpdateType | readonly UpdateType[] | '*', handler: Handler<any>): this {
    const wanted: Set<string> | undefined =
      type === '*' ? undefined : new Set<string>(typeof type === 'string' ? [type] : [...type]);
    this.layers.push({
      match: (ctx) => wanted === undefined || wanted.has(ctx.type),
      fn: handler,
    });
    return this;
  }

  /** `/command` handler. Matches `message` (and `business_message`); pass `include_edited` for edited messages. */
  command(
    names: string | readonly string[],
    handler: MessageHandler,
    options: { include_edited?: boolean } = {},
  ): this {
    const list = typeof names === 'string' ? [names] : [...names];
    const wanted = new Set(list.map((n) => n.replace(/^\//, '').toLowerCase()));
    const types = options.include_edited ? MESSAGE_TYPES_EDITED : MESSAGE_TYPES;
    this.layers.push({
      match: (ctx) => {
        if (!types.has(ctx.type) || !ctx.command || !wanted.has(ctx.command.name)) return false;
        if (this.username && ctx.command.mention && ctx.command.mention !== this.username) return false;
        return true;
      },
      fn: handler,
    });
    return this;
  }

  /** Text match on message updates. String = case-sensitive substring; RegExp stores the match in `ctx.hears_match`. */
  hears(pattern: string | RegExp, handler: MessageHandler): this {
    this.layers.push({
      match: (ctx) => {
        if (!MESSAGE_TYPES.has(ctx.type)) return false;
        const text = ctx.text;
        if (text === undefined) return false;
        if (typeof pattern === 'string') return text.includes(pattern);
        pattern.lastIndex = 0;
        const match = pattern.exec(text);
        if (!match) return false;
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
  callback(pattern: CallbackPattern, handler: CallbackHandler): this {
    this.layers.push({
      match: (ctx) => {
        if (ctx.type !== 'callback_query') return false;
        const data = ctx.data;
        if (data === undefined) return false;
        if (typeof pattern === 'string') {
          let rest: string | undefined;
          if (data === pattern) rest = '';
          else if (pattern.endsWith(':') && data.startsWith(pattern)) rest = data.slice(pattern.length);
          else if (!pattern.endsWith(':') && data.startsWith(`${pattern}:`)) rest = data.slice(pattern.length + 1);
          if (rest === undefined) return false;
          ctx.state.callback_rest = rest;
          return true;
        }
        if (pattern instanceof RegExp) {
          pattern.lastIndex = 0;
          const match = pattern.exec(data);
          if (!match) return false;
          ctx.state.callback_match = match;
          return true;
        }
        return pattern(data, ctx as unknown as Context<CallbackQuery>);
      },
      fn: handler,
    });
    return this;
  }

  /** Generic predicate layer: runs `handler` when `predicate(ctx)` is truthy. */
  filter(predicate: Predicate<any>, handler: Handler<any>): this {
    this.layers.push({ match: predicate, fn: handler });
    return this;
  }

  /** Runs when no other layer matched (and every matching middleware passed through). */
  otherwise(handler: Handler<any>): this {
    this.fallback_layers.push({ match: () => true, fn: handler });
    return this;
  }

  /** Sets the error handler invoked when a layer throws. */
  catch(handler: (err: unknown, ctx: Context<any>) => unknown): this {
    this.error_handler = handler;
    return this;
  }

  /** Builds a tgcloud handler module default export for `handlers/<type>.js`. */
  handler<T extends UpdateType>(type: T): TgDefaultHandler<UpdatePayloads[T]> {
    return async (payload: UpdatePayloads[T], tg_ctx: TgHandlerContext): Promise<boolean> => {
      return this.dispatch(type, payload, tg_ctx);
    };
  }

  /** Runs the middleware chain for one update. Returns true if some layer handled it. */
  async dispatch<T extends UpdateType>(
    type: T,
    payload: UpdatePayloads[T],
    tg_ctx?: TgHandlerContext,
  ): Promise<boolean> {
    const ctx = new Context({
      type,
      payload,
      runtime: this.runtime,
      update: tg_ctx?.update,
      tg_ctx,
    });
    try {
      return await this.run(ctx, 0, this.all_layers());
    } catch (err) {
      await this.report_error(err, ctx);
      return true;
    }
  }

  private all_layers(): Layer[] {
    return this.fallback_layers.length ? [...this.layers, ...this.fallback_layers] : this.layers;
  }

  private async run(ctx: Context<any>, start: number, layers: Layer[]): Promise<boolean> {
    for (let i = start; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer) continue;
      if (!(await layer.match(ctx))) continue;

      let next_promise: Promise<boolean> | undefined;
      const next: Next = () => {
        if (next_promise === undefined) next_promise = this.run(ctx, i + 1, layers);
        return next_promise;
      };
      await layer.fn(ctx, next);
      if (next_promise !== undefined) return await next_promise;
      return true;
    }
    return false;
  }

  private async report_error(err: unknown, ctx: Context<any>): Promise<void> {
    try {
      if (this.error_handler) {
        await this.error_handler(err, ctx);
        return;
      }
      console.error('[tgcloud-bot] handler error:', err);
    } catch (nested) {
      console.error('[tgcloud-bot] error handler failed:', nested, 'original:', err);
    }
  }
}
