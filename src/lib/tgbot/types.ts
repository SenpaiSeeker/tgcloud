import type { Update, Chat, User } from './telegram/types_generated.ts';
import type { Context } from './context.ts';

/**
 * Payload type for each update type. tgcloud calls `handlers/<type>.js` with the
 * update's payload (the field of `Update`) as its first argument.
 */
export type UpdatePayloads = {
  [K in Exclude<keyof Update, 'update_id'>]-?: NonNullable<Update[K]>;
};

export type UpdateType = keyof UpdatePayloads & string;
export type PayloadOf<T extends UpdateType> = UpdatePayloads[T];

/** Second argument tgcloud passes to every handler. */
export interface TgHandlerContext {
  update?: Update;
  [key: string]: unknown;
}

/** Shape of a `tgcloud/handlers/<type>.js` default export. */
export type TgDefaultHandler<T = unknown> = (payload: T, ctx: TgHandlerContext) => unknown | Promise<unknown>;

/** Per-invocation context handed to `tasks/*.js`. */
export interface TaskMeta {
  name: string;
  enqueued_at?: number;
  run_at?: number;
  schedule?: { name: string; time: number };
}

export interface TaskTriggerContext {
  task?: TaskMeta;
  [key: string]: unknown;
}

/** Per-invocation context handed to `endpoints/*.js`. Mini App init data is verified by the platform. */
export interface EndpointInitData {
  user?: User;
  chat?: Chat;
  start_param?: string;
  auth_date?: number;
  [key: string]: unknown;
}

export interface EndpointContext {
  initData?: EndpointInitData;
  [key: string]: unknown;
}

export type MaybePromise<T> = T | Promise<T>;

/** Calls the next matching layer in the bot's middleware chain. Resolves true if a layer handled the update. */
export type Next = () => Promise<boolean>;

/** Middleware or handler: `(ctx, next)`. Call `next()` to pass the update further down the chain. */
export type Middleware<T = any> = (ctx: Context<T>, next: Next) => unknown | Promise<unknown>;
export type Handler<T = any> = Middleware<T>;
export type Predicate<T = any> = (ctx: Context<T>) => boolean | Promise<boolean>;

/** Framework error with a stable machine-readable code. */
export class TgError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TgError';
    this.code = code;
  }
}
