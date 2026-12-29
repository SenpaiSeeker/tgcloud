import type { Context } from './context.ts';

export type ChatType = 'private' | 'group' | 'supergroup' | 'channel';
export type Filter = (ctx: Context<any>) => boolean;

export function chat_type(...types: ChatType[]): Filter {
  return (ctx) => {
    const type = ctx.chat?.type;
    return type !== undefined && (types as string[]).includes(type);
  };
}

export const is_private: Filter = (ctx) => ctx.chat?.type === 'private';
export const is_group: Filter = (ctx) => ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
export const is_channel: Filter = (ctx) => ctx.chat?.type === 'channel';

export function from_user(...ids: number[]): Filter {
  return (ctx) => ctx.user_id !== undefined && ids.includes(ctx.user_id);
}

export function chat_id_is(...ids: number[]): Filter {
  return (ctx) => ctx.chat_id !== undefined && ids.includes(ctx.chat_id);
}

export const has_text: Filter = (ctx) => typeof ctx.text === 'string' && ctx.text.length > 0;
export const has_caption: Filter = (ctx) => typeof ctx.caption === 'string' && ctx.caption.length > 0;
export const is_reply: Filter = (ctx) => ctx.message?.reply_to_message !== undefined;
export const is_forwarded: Filter = (ctx) => ctx.message?.forward_origin !== undefined;
export const is_bot_command: Filter = (ctx) => ctx.command !== undefined;
export const has_photo: Filter = (ctx) => (ctx.message?.photo?.length ?? 0) > 0;
export const has_document: Filter = (ctx) => ctx.message?.document !== undefined;
export const has_video: Filter = (ctx) => ctx.message?.video !== undefined;
export const has_voice: Filter = (ctx) => ctx.message?.voice !== undefined;
export const has_audio: Filter = (ctx) => ctx.message?.audio !== undefined;
export const has_animation: Filter = (ctx) => ctx.message?.animation !== undefined;
export const has_sticker: Filter = (ctx) => ctx.message?.sticker !== undefined;
export const has_location: Filter = (ctx) => ctx.message?.location !== undefined;
export const has_contact: Filter = (ctx) => ctx.message?.contact !== undefined;
export const has_poll: Filter = (ctx) => ctx.message?.poll !== undefined;
export const has_dice: Filter = (ctx) => ctx.message?.dice !== undefined;

/** Matches message text: a string matches by substring, a RegExp by `exec` (result stored in `ctx.state.hears_match`). */
export function text_matches(pattern: string | RegExp): Filter {
  return (ctx) => {
    const text = ctx.text;
    if (text === undefined) return false;
    if (typeof pattern === 'string') return text.includes(pattern);
    const match = pattern.exec(text);
    if (match) ctx.state.hears_match = match;
    return match !== null;
  };
}

export function command_is(...names: string[]): Filter {
  const normalized = names.map((n) => n.replace(/^\//, '').toLowerCase());
  return (ctx) => ctx.command !== undefined && normalized.includes(ctx.command.name);
}

/** True when the message is from a chat admin (async: calls getChatMember; falls back to false on errors). */
export function is_chat_admin(chat_id?: number): (ctx: Context<any>) => Promise<boolean> {
  return async (ctx: Context<any>): Promise<boolean> => {
    const target_chat = chat_id ?? ctx.chat_id;
    const user_id = ctx.user_id;
    if (target_chat === undefined || user_id === undefined) return false;
    try {
      const member = await ctx.api.getChatMember({ chat_id: target_chat, user_id });
      const status = (member as { status?: string }).status;
      return status === 'creator' || status === 'administrator';
    } catch {
      return false;
    }
  };
}
