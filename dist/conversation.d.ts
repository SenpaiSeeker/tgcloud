import type { Context } from './context.js';
import type { SendMessageParams } from './telegram/methods.generated.js';
import type { Middleware } from './types.js';
import type { SessionOptions } from './session.js';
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
    prompt: string | ((ctx: Context<any>, data: T) => string | void | Promise<string | void>);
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
export declare class Conversation<T extends object = Record<string, unknown>> {
    readonly name: string;
    private readonly steps;
    private readonly options;
    private readonly cancel_commands;
    constructor(options: ConversationOptions<T>);
    private store;
    is_active(ctx: Context<any>): Promise<boolean>;
    /** Starts the conversation: stores a fresh state and sends the first prompt. */
    start(ctx: Context<any>): Promise<void>;
    private send_prompt;
    /**
     * Consumes one update if it belongs to an active conversation.
     * Returns true when consumed. Other commands pass through untouched.
     */
    handle(ctx: Context<any>): Promise<boolean>;
    /** Middleware that feeds active conversations; register with `bot.use(conversation.middleware())` before commands. */
    middleware(): Middleware<any>;
}
