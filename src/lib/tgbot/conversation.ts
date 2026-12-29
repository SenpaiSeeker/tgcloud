import type { Context } from './context.ts';
import type { SendMessageParams } from './telegram/methods_generated.ts';
import type { Middleware } from './types.ts';
import type { SessionOptions } from './session.ts';

export interface ConversationState<T extends object> {
  /** Index of the step waiting for input. */
  step: number;
  data: T;
}

export interface ConversationStep<T extends object> {
  /**
   * Prompt sent when this step becomes active. A function may return a string
   * (sent via `ctx.reply`) or nothing (if it sent the prompt itself).
   */
  prompt:
    | string
    | ((ctx: Context<any>, data: T) => string | void | Promise<string | void>);
  /** Extra sendMessage params for the prompt (`parse_mode`, `reply_markup`, ...). */
  extra?: Omit<SendMessageParams, 'chat_id' | 'text'>;
  /**
   * Handles the user's text. Mutate `data` to store values. Return a non-empty
   * string to reject the input: it is sent back as an error and the step repeats.
   */
  on_text?: (ctx: Context<any>, text: string, data: T) => void | string | Promise<void | string>;
}

export interface ConversationOptions<T extends object> {
  /** Name of the conversation; also namespaces its session key. */
  name: string;
  steps: ConversationStep<T>[];
  /** Called after the final step succeeds. The session is cleared before this runs. */
  on_done: (ctx: Context<any>, data: T) => unknown | Promise<unknown>;
  /** Command names that cancel the conversation. Default `['cancel']`. */
  cancel_commands?: string[];
  /** Called when the user cancels. Session is already cleared. */
  on_cancel?: (ctx: Context<any>, data: T) => unknown | Promise<unknown>;
  /** Optional text sent on cancel when `on_cancel` is not provided. */
  cancel_text?: string;
  /** Text sent when input is not text during a step. Default `'Please send text.'`. */
  non_text_text?: string;
  /** Session options (`ttl`, `scope`, `storage`). The name is managed by the conversation. */
  session?: Omit<SessionOptions<ConversationState<T>>, 'name'>;
}

/**
 * Linear text-input dialog stored in tgcloud kv per user/chat.
 *
 *   const signup = new Conversation<{ name: string }>({ ... });
 *   bot.use(signup.middleware());
 *   bot.command('signup', (ctx) => signup.start(ctx));
 */
export class Conversation<T extends object = Record<string, unknown>> {
  readonly name: string;
  private readonly steps: ConversationStep<T>[];
  private readonly options: ConversationOptions<T>;
  private readonly cancel_commands: Set<string>;

  constructor(options: ConversationOptions<T>) {
    if (!options.name) throw new Error('Conversation name must not be empty');
    if (!options.steps.length) throw new Error('Conversation needs at least one step');
    this.options = options;
    this.name = options.name;
    this.steps = options.steps;
    this.cancel_commands = new Set(
      (options.cancel_commands ?? ['cancel']).map((c) => c.replace(/^\//, '').toLowerCase()),
    );
  }

  private store(ctx: Context<any>) {
    return ctx.session<ConversationState<T>>(`conv_${this.name}`, {
      ...(this.options.session ?? {}),
    });
  }

  async is_active(ctx: Context<any>): Promise<boolean> {
    const state = await this.store(ctx).peek();
    return state !== null && typeof state === 'object' && typeof state.step === 'number';
  }

  /** Starts the conversation: stores a fresh state and sends the first prompt. */
  async start(ctx: Context<any>): Promise<void> {
    const data = {} as T;
    await this.store(ctx).set({ step: 0, data });
    await this.send_prompt(ctx, 0, data);
  }

  private async send_prompt(ctx: Context<any>, index: number, data: T): Promise<void> {
    const step = this.steps[index];
    if (!step) return;
    const content = typeof step.prompt === 'function' ? await step.prompt(ctx, data) : step.prompt;
    if (typeof content !== 'string' || content.length === 0) return;
    await ctx.reply(content, step.extra ?? {});
  }

  /**
   * Consumes one update if it belongs to an active conversation.
   * Returns true when consumed. Other commands pass through untouched.
   */
  async handle(ctx: Context<any>): Promise<boolean> {
    if (ctx.type !== 'message' && ctx.type !== 'business_message') return false;
    const store = this.store(ctx);
    const state = await store.peek();
    if (!state || typeof state !== 'object' || typeof state.step !== 'number') return false;

    if (ctx.command) {
      if (this.cancel_commands.has(ctx.command.name)) {
        await store.clear();
        if (this.options.on_cancel) await this.options.on_cancel(ctx, state.data);
        else if (this.options.cancel_text) await ctx.reply(this.options.cancel_text);
        return true;
      }
      return false;
    }

    const text = ctx.text;
    if (text === undefined) {
      const message = this.options.non_text_text ?? 'Please send text.';
      if (message) await ctx.reply(message);
      return true;
    }

    const index = state.step;
    const step = this.steps[index];
    if (!step) {
      await store.clear();
      return false;
    }

    if (step.on_text) {
      const error = await step.on_text(ctx, text, state.data);
      if (typeof error === 'string' && error.length > 0) {
        await ctx.reply(error);
        return true;
      }
    }

    const next_index = index + 1;
    if (next_index < this.steps.length) {
      await store.set({ step: next_index, data: state.data });
      await this.send_prompt(ctx, next_index, state.data);
    } else {
      await store.clear();
      await this.options.on_done(ctx, state.data);
    }
    return true;
  }

  /** Middleware that feeds active conversations; register with `bot.use(conversation.middleware())` before commands. */
  middleware(): Middleware<any> {
    return async (ctx, next) => {
      if (await this.handle(ctx)) return;
      await next();
    };
  }
}
