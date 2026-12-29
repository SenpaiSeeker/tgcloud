import { bot } from '../lib/bot.ts';

// handlers/message.js — tgcloud calls the default export with the Message payload.
export default bot.handler('message');
