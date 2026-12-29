import { TgError } from './types.js';
import { parse_command } from './command.js';
import { split_text } from './format.js';
import { session_store } from './session.js';
const MESSAGE_UPDATE_TYPES = new Set([
    'message',
    'edited_message',
    'channel_post',
    'edited_channel_post',
    'business_message',
    'edited_business_message',
    'guest_message',
]);
/**
 * Everything a handler needs for one update: the tgcloud payload, the full
 * `Update`, derived getters (`ctx.chat_id`, `ctx.command`, `ctx.data`, ...) and
 * Bot API shortcuts that always talk to the right chat/message.
 */
export class Context {
    type;
    payload;
    runtime;
    update;
    tg_ctx;
    /** Per-invocation scratch space shared by middleware and handlers. */
    state = {};
    /** Parsed `/command` for message updates. */
    command;
    constructor(init) {
        this.type = init.type;
        this.payload = init.payload;
        this.runtime = init.runtime;
        this.update = init.update;
        this.tg_ctx = init.tg_ctx;
        this.command = parse_command(this.text);
    }
    get api() {
        return this.runtime.api;
    }
    /** The incoming message for message-like updates, or the accessible callback message. */
    get message() {
        return this.source_message();
    }
    source_message() {
        if (MESSAGE_UPDATE_TYPES.has(this.type))
            return this.payload;
        const cb = this.callback_query;
        if (cb?.message) {
            const msg = cb.message;
            if (msg.chat && typeof msg.message_id === 'number' && msg.date !== 0)
                return msg;
        }
        return undefined;
    }
    get callback_query() {
        return this.type === 'callback_query' ? this.payload : undefined;
    }
    get from() {
        const p = this.payload;
        return p?.from ?? p?.user;
    }
    get chat() {
        const p = this.payload;
        if (p?.chat)
            return p.chat;
        const cb = this.callback_query;
        const msg = cb?.message;
        return msg?.chat;
    }
    get chat_id() {
        return this.chat?.id;
    }
    get user_id() {
        return this.from?.id;
    }
    get text() {
        return this.source_message()?.text;
    }
    get caption() {
        return this.source_message()?.caption;
    }
    /** Raw callback data for `callback_query` updates. */
    get data() {
        return this.callback_query?.data;
    }
    /** Arguments after `/command` (message updates only). */
    get args() {
        return this.command?.args;
    }
    /** Arguments set by `bot.callback(prefix, ...)`: the remainder after the prefix. */
    get callback_rest() {
        return this.state.callback_rest;
    }
    /** Arguments set by `bot.callback(prefix, ...)`, split on `:` and URI-decoded. */
    get callback_parts() {
        const rest = this.callback_rest;
        if (!rest)
            return [];
        return rest.split(':').map((part) => {
            try {
                return decodeURIComponent(part);
            }
            catch {
                return part;
            }
        });
    }
    /** Regex match set by `bot.callback(/re/, ...)` or `bot.hears(/re/, ...)`. */
    get callback_match() {
        return this.state.callback_match;
    }
    get hears_match() {
        return this.state.hears_match;
    }
    require_chat_id() {
        const chat_id = this.chat_id;
        if (chat_id === undefined)
            throw new TgError('NO_CHAT', 'This update has no chat to reply to');
        return chat_id;
    }
    edit_target() {
        const cb = this.callback_query;
        if (cb) {
            if (cb.inline_message_id)
                return { inline_message_id: cb.inline_message_id };
            const msg = cb.message;
            if (msg?.chat && typeof msg.message_id === 'number') {
                return { chat_id: msg.chat.id, message_id: msg.message_id };
            }
        }
        const msg = this.source_message();
        if (msg)
            return { chat_id: msg.chat.id, message_id: msg.message_id };
        return undefined;
    }
    // ------------------------------------------------------------------ sending
    /** Sends a message to the update's chat. */
    async reply(text, extra = {}) {
        return this.api.sendMessage({ ...extra, chat_id: this.require_chat_id(), text });
    }
    reply_html(text, extra = {}) {
        return this.reply(text, { ...extra, parse_mode: 'HTML' });
    }
    reply_markdown(text, extra = {}) {
        return this.reply(text, { ...extra, parse_mode: 'MarkdownV2' });
    }
    /** Sends a rich message (tables, buttons, ...). A string is treated as `html`. */
    async reply_rich(rich_message, extra = {}) {
        const payload = typeof rich_message === 'string' ? { html: rich_message } : rich_message;
        return this.api.sendRichMessage({ ...extra, chat_id: this.require_chat_id(), rich_message: payload });
    }
    /** Splits plain text into <= 4096-char chunks and sends them in order. No parse_mode splitting awareness. */
    async reply_long(text, extra = {}, limit = 4096) {
        const chunks = split_text(text, limit);
        const sent = [];
        for (const chunk of chunks)
            sent.push(await this.reply(chunk, extra));
        return sent;
    }
    async reply_photo(photo, extra = {}) {
        return this.api.sendPhoto({ ...extra, chat_id: this.require_chat_id(), photo });
    }
    async reply_document(document, extra = {}) {
        return this.api.sendDocument({ ...extra, chat_id: this.require_chat_id(), document });
    }
    async reply_video(video, extra = {}) {
        return this.api.sendVideo({ ...extra, chat_id: this.require_chat_id(), video });
    }
    async reply_media_group(media, extra = {}) {
        return this.api.sendMediaGroup({ ...extra, chat_id: this.require_chat_id(), media });
    }
    async reply_location(latitude, longitude, extra = {}) {
        return this.api.sendLocation({ ...extra, chat_id: this.require_chat_id(), latitude, longitude });
    }
    /** Sends a chat action (`typing`, `upload_photo`, ...). */
    async chat_action(action) {
        return this.api.sendChatAction({ chat_id: this.require_chat_id(), action });
    }
    // ------------------------------------------------------------------ editing
    /** Edits the callback's message (or the source message), text and optionally markup. */
    async edit(text, extra = {}) {
        const target = this.edit_target();
        if (!target)
            throw new TgError('NO_EDIT_TARGET', 'This update has no editable message');
        return this.api.editMessageText({ ...extra, ...target, text });
    }
    edit_html(text, extra = {}) {
        return this.edit(text, { ...extra, parse_mode: 'HTML' });
    }
    /** Replaces the inline keyboard of the editable message. Omit the markup to remove it. */
    async edit_markup(reply_markup, extra = {}) {
        const target = this.edit_target();
        if (!target)
            throw new TgError('NO_EDIT_TARGET', 'This update has no editable message');
        return this.api.editMessageReplyMarkup({
            ...extra,
            ...target,
            ...(reply_markup ? { reply_markup } : {}),
        });
    }
    /** Deletes the source message. Returns false when the update has no deletable message. */
    async delete_message() {
        const msg = this.source_message();
        if (!msg)
            return false;
        try {
            return await this.api.deleteMessage({ chat_id: msg.chat.id, message_id: msg.message_id });
        }
        catch (err) {
            if (is_message_gone(err))
                return true;
            throw err;
        }
    }
    // ------------------------------------------------------------------ callbacks & reactions
    /** Answers the callback query. Returns false when this is not a callback update. */
    async answer(text, extra = {}) {
        const cb = this.callback_query;
        if (!cb)
            return false;
        return this.api.answerCallbackQuery({
            ...extra,
            ...(text !== undefined ? { text } : {}),
            callback_query_id: cb.id,
        });
    }
    /** Sets a reaction on the source message. A bare string is treated as an emoji reaction. */
    async react(reaction) {
        const msg = this.source_message();
        if (!msg)
            return false;
        const list = typeof reaction === 'string'
            ? [{ type: 'emoji', emoji: reaction }]
            : Array.isArray(reaction)
                ? reaction
                : [reaction];
        return this.api.setMessageReaction({ chat_id: msg.chat.id, message_id: msg.message_id, reaction: list });
    }
    // ------------------------------------------------------------------ sessions
    /** Per-chat/per-user state stored in tgcloud `kv` (default) or `cache`. */
    session(name_or_options, options = {}) {
        const opts = typeof name_or_options === 'string' ? { ...options, name: name_or_options } : (name_or_options ?? {});
        return session_store({ runtime: this.runtime, chat_id: this.chat_id, user_id: this.user_id }, opts);
    }
}
function is_message_gone(err) {
    const e = err;
    if (!e || typeof e !== 'object')
        return false;
    if (e.code !== 400)
        return false;
    const description = String(e.description ?? '').toLowerCase();
    return description.includes('message to delete not found') || description.includes('message can\'t be deleted');
}
