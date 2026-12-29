export function chat_type(...types) {
    return (ctx) => {
        const type = ctx.chat?.type;
        return type !== undefined && types.includes(type);
    };
}
export const is_private = (ctx) => ctx.chat?.type === 'private';
export const is_group = (ctx) => ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
export const is_channel = (ctx) => ctx.chat?.type === 'channel';
export function from_user(...ids) {
    return (ctx) => ctx.user_id !== undefined && ids.includes(ctx.user_id);
}
export function chat_id_is(...ids) {
    return (ctx) => ctx.chat_id !== undefined && ids.includes(ctx.chat_id);
}
export const has_text = (ctx) => typeof ctx.text === 'string' && ctx.text.length > 0;
export const has_caption = (ctx) => typeof ctx.caption === 'string' && ctx.caption.length > 0;
export const is_reply = (ctx) => ctx.message?.reply_to_message !== undefined;
export const is_forwarded = (ctx) => ctx.message?.forward_origin !== undefined;
export const is_bot_command = (ctx) => ctx.command !== undefined;
export const has_photo = (ctx) => (ctx.message?.photo?.length ?? 0) > 0;
export const has_document = (ctx) => ctx.message?.document !== undefined;
export const has_video = (ctx) => ctx.message?.video !== undefined;
export const has_voice = (ctx) => ctx.message?.voice !== undefined;
export const has_audio = (ctx) => ctx.message?.audio !== undefined;
export const has_animation = (ctx) => ctx.message?.animation !== undefined;
export const has_sticker = (ctx) => ctx.message?.sticker !== undefined;
export const has_location = (ctx) => ctx.message?.location !== undefined;
export const has_contact = (ctx) => ctx.message?.contact !== undefined;
export const has_poll = (ctx) => ctx.message?.poll !== undefined;
export const has_dice = (ctx) => ctx.message?.dice !== undefined;
/** Matches message text: a string matches by substring, a RegExp by `exec` (result stored in `ctx.state.hears_match`). */
export function text_matches(pattern) {
    return (ctx) => {
        const text = ctx.text;
        if (text === undefined)
            return false;
        if (typeof pattern === 'string')
            return text.includes(pattern);
        const match = pattern.exec(text);
        if (match)
            ctx.state.hears_match = match;
        return match !== null;
    };
}
export function command_is(...names) {
    const normalized = names.map((n) => n.replace(/^\//, '').toLowerCase());
    return (ctx) => ctx.command !== undefined && normalized.includes(ctx.command.name);
}
/** True when the message is from a chat admin (async: calls getChatMember; falls back to false on errors). */
export function is_chat_admin(chat_id) {
    return async (ctx) => {
        const target_chat = chat_id ?? ctx.chat_id;
        const user_id = ctx.user_id;
        if (target_chat === undefined || user_id === undefined)
            return false;
        try {
            const member = await ctx.api.getChatMember({ chat_id: target_chat, user_id });
            const status = member.status;
            return status === 'creator' || status === 'administrator';
        }
        catch {
            return false;
        }
    };
}
