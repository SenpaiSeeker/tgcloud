// Live tgcloud runtime entry point (package subpath `tgcloud-bot/tgcloud`).
// Imports the platform `sdk` module, which exists only inside Telegram Serverless
// (or when mocked in tests).
import { Bot } from './bot.js';
import { create_tgcloud_runtime } from './tgcloud_runtime.js';
export * from './tgcloud_runtime.js';
/** Creates a Bot bound to the live tgcloud runtime (`sdk`: api, kv, cache, tasks, fetch). */
export function create_bot(options = {}) {
    return new Bot({ ...options, runtime: create_tgcloud_runtime() });
}
