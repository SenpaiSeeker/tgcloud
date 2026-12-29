/**
 * Linear text-input dialog stored in tgcloud kv per user/chat.
 *
 *   const signup = new Conversation<{ name: string }>({ ... });
 *   bot.use(signup.middleware());
 *   bot.command('signup', (ctx) => signup.start(ctx));
 */
export class Conversation {
    name;
    steps;
    options;
    cancel_commands;
    constructor(options) {
        if (!options.name)
            throw new Error('Conversation name must not be empty');
        if (!options.steps.length)
            throw new Error('Conversation needs at least one step');
        this.options = options;
        this.name = options.name;
        this.steps = options.steps;
        this.cancel_commands = new Set((options.cancel_commands ?? ['cancel']).map((c) => c.replace(/^\//, '').toLowerCase()));
    }
    store(ctx) {
        return ctx.session(`conv_${this.name}`, {
            ...(this.options.session ?? {}),
        });
    }
    async is_active(ctx) {
        const state = await this.store(ctx).peek();
        return state !== null && typeof state === 'object' && typeof state.step === 'number';
    }
    /** Starts the conversation: stores a fresh state and sends the first prompt. */
    async start(ctx) {
        const data = {};
        await this.store(ctx).set({ step: 0, data });
        await this.send_prompt(ctx, 0, data);
    }
    async send_prompt(ctx, index, data) {
        const step = this.steps[index];
        if (!step)
            return;
        const content = typeof step.prompt === 'function' ? await step.prompt(ctx, data) : step.prompt;
        if (typeof content !== 'string' || content.length === 0)
            return;
        await ctx.reply(content, step.extra ?? {});
    }
    /**
     * Consumes one update if it belongs to an active conversation.
     * Returns true when consumed. Other commands pass through untouched.
     */
    async handle(ctx) {
        if (ctx.type !== 'message' && ctx.type !== 'business_message')
            return false;
        const store = this.store(ctx);
        const state = await store.peek();
        if (!state || typeof state !== 'object' || typeof state.step !== 'number')
            return false;
        if (ctx.command) {
            if (this.cancel_commands.has(ctx.command.name)) {
                await store.clear();
                if (this.options.on_cancel)
                    await this.options.on_cancel(ctx, state.data);
                else if (this.options.cancel_text)
                    await ctx.reply(this.options.cancel_text);
                return true;
            }
            return false;
        }
        const text = ctx.text;
        if (text === undefined) {
            const message = this.options.non_text_text ?? 'Please send text.';
            if (message)
                await ctx.reply(message);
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
        }
        else {
            await store.clear();
            await this.options.on_done(ctx, state.data);
        }
        return true;
    }
    /** Middleware that feeds active conversations; register with `bot.use(conversation.middleware())` before commands. */
    middleware() {
        return async (ctx, next) => {
            if (await this.handle(ctx))
                return;
            await next();
        };
    }
}
