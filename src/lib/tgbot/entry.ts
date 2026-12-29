import type { EnqueueOptions, Runtime } from './runtime.ts';
import { TgError } from './types.ts';
import type { EndpointContext, TaskMeta, TaskTriggerContext, TgDefaultHandler, TgHandlerContext } from './types.ts';

/** Identity wrapper that types a tgcloud handler module default export. */
export function define_handler<T = unknown>(
  fn: (payload: T, ctx: TgHandlerContext) => unknown | Promise<unknown>,
): TgDefaultHandler<T> {
  return fn;
}

/** Types a `tgcloud/tasks/<name>.js` default export: `(input, ctx)` where `ctx.task` describes the run. */
export function define_task<TInput extends object = Record<string, unknown>>(
  fn: (input: TInput, ctx: TaskTriggerContext) => unknown | Promise<unknown>,
): (input: TInput, ctx: TaskTriggerContext) => Promise<unknown> {
  return async (input, ctx) => fn(input, ctx);
}

/** Types a `tgcloud/endpoints/<name>.js` default export: `(input, ctx)` where `ctx.initData` is platform-verified. */
export function define_endpoint<TInput extends object = Record<string, unknown>, TOutput = unknown>(
  fn: (input: TInput, ctx: EndpointContext) => TOutput | Promise<TOutput>,
): (input: TInput, ctx: EndpointContext) => Promise<TOutput> {
  return async (input, ctx) => fn(input, ctx);
}

/** `ctx.task` for task invocations, typed. */
export function task_meta(ctx: TaskTriggerContext): TaskMeta | undefined {
  return ctx.task;
}

/**
 * Re-enqueues the currently running task under its own name — the only way to
 * continue work later, retry, or wait out a flood limit (the runtime has no timers,
 * tasks run at most once, and `tasks.enqueue` accepts at most 24h ahead).
 */
export async function reschedule(
  runtime: Runtime,
  ctx: TaskTriggerContext,
  input: object,
  options: EnqueueOptions = {},
): Promise<void> {
  const name = ctx.task?.name;
  if (!name) throw new TgError('NO_TASK', 'ctx.task.name is missing — not running inside a task');
  if (!runtime.tasks) throw new TgError('NO_TASKS', 'Runtime has no tasks client');
  await runtime.tasks.enqueue(name, input, options);
}
