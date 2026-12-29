import { Bot, type BotOptions } from './bot.js';
export * from './tgcloud_runtime.js';
/** Creates a Bot bound to the live tgcloud runtime (`sdk`: api, kv, cache, tasks, fetch). */
export declare function create_bot(options?: Omit<BotOptions, 'runtime'>): Bot;
