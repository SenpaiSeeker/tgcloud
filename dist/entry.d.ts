import type { EnqueueOptions, Runtime } from './runtime.js';
import type { EndpointContext, TaskMeta, TaskTriggerContext, TgDefaultHandler, TgHandlerContext } from './types.js';
/** Identity wrapper that types a tgcloud handler module default export. */
export declare function define_handler<T = unknown>(fn: (payload: T, ctx: TgHandlerContext) => unknown | Promise<unknown>): TgDefaultHandler<T>;
/** Types a `tgcloud/tasks/<name>.js` default export: `(input, ctx)` where `ctx.task` describes the run. */
export declare function define_task<TInput extends object = Record<string, unknown>>(fn: (input: TInput, ctx: TaskTriggerContext) => unknown | Promise<unknown>): (input: TInput, ctx: TaskTriggerContext) => Promise<unknown>;
/** Types a `tgcloud/endpoints/<name>.js` default export: `(input, ctx)` where `ctx.initData` is platform-verified. */
export declare function define_endpoint<TInput extends object = Record<string, unknown>, TOutput = unknown>(fn: (input: TInput, ctx: EndpointContext) => TOutput | Promise<TOutput>): (input: TInput, ctx: EndpointContext) => Promise<TOutput>;
/** `ctx.task` for task invocations, typed. */
export declare function task_meta(ctx: TaskTriggerContext): TaskMeta | undefined;
/**
 * Re-enqueues the currently running task under its own name — the only way to
 * continue work later, retry, or wait out a flood limit (the runtime has no timers,
 * tasks run at most once, and `tasks.enqueue` accepts at most 24h ahead).
 */
export declare function reschedule(runtime: Runtime, ctx: TaskTriggerContext, input: object, options?: EnqueueOptions): Promise<void>;
