// Live tgcloud runtime entry point (package subpath `tgcloud-bot/tgcloud`).
// Imports the platform `sdk` module, which exists only inside Telegram Serverless
// (or when mocked in tests).
import { Bot, type BotOptions } from './bot.ts';
import { create_tgcloud_runtime } from './tgcloud_runtime.ts';

export * from './tgcloud_runtime.ts';

/** Creates a Bot bound to the live tgcloud runtime (`sdk`: api, kv, cache, tasks, fetch). */
export function create_bot(options: Omit<BotOptions, 'runtime'> = {}): Bot {
  return new Bot({ ...options, runtime: create_tgcloud_runtime() });
}
