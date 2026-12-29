import type { BotApi, AnswerCallbackQueryParams, EditMessageReplyMarkupParams, EditMessageTextParams, SendDocumentParams, SendLocationParams, SendMediaGroupParams, SendMessageParams, SendPhotoParams, SendRichMessageParams, SendVideoParams } from './telegram/methods_generated.js';
import type { CallbackQuery, Chat, InlineKeyboardMarkup, InputRichMessage, Message, ReactionType, Update, User } from './telegram/types_generated.js';
import type { InputFile } from 'sdk';
import type { Runtime } from './runtime.js';
import type { TgHandlerContext, UpdateType } from './types.js';
import { type CommandInfo } from './command.js';
import { type SessionOptions, type SessionStore } from './session.js';
export interface ContextInit<T> {
    type: UpdateType;
    payload: T;
    runtime: Runtime;
    update?: Update;
    tg_ctx?: TgHandlerContext;
}
/**
 * Everything a handler needs for one update: the tgcloud payload, the full
 * `Update`, derived getters (`ctx.chat_id`, `ctx.command`, `ctx.data`, ...) and
 * Bot API shortcuts that always talk to the right chat/message.
 */
export declare class Context<T = unknown> {
    readonly type: UpdateType;
    readonly payload: T;
    readonly runtime: Runtime;
    readonly update?: Update;
    readonly tg_ctx?: TgHandlerContext;
    /** Per-invocation scratch space shared by middleware and handlers. */
    readonly state: Record<string, unknown>;
    /** Parsed `/command` for message updates. */
    readonly command?: CommandInfo;
    constructor(init: ContextInit<T>);
    get api(): BotApi;
    /** The incoming message for message-like updates, or the accessible callback message. */
    get message(): Message | undefined;
    source_message(): Message | undefined;
    get callback_query(): CallbackQuery | undefined;
    get from(): User | undefined;
    get chat(): Chat | undefined;
    get chat_id(): number | undefined;
    get user_id(): number | undefined;
    get text(): string | undefined;
    get caption(): string | undefined;
    /** Raw callback data for `callback_query` updates. */
    get data(): string | undefined;
    /** Arguments after `/command` (message updates only). */
    get args(): string | undefined;
    /** Arguments set by `bot.callback(prefix, ...)`: the remainder after the prefix. */
    get callback_rest(): string | undefined;
    /** Arguments set by `bot.callback(prefix, ...)`, split on `:` and URI-decoded. */
    get callback_parts(): string[];
    /** Regex match set by `bot.callback(/re/, ...)` or `bot.hears(/re/, ...)`. */
    get callback_match(): RegExpExecArray | undefined;
    get hears_match(): RegExpExecArray | undefined;
    private require_chat_id;
    private edit_target;
    /** Sends a message to the update's chat. */
    reply(text: string, extra?: Omit<SendMessageParams, 'chat_id' | 'text'>): Promise<Message>;
    reply_html(text: string, extra?: Omit<SendMessageParams, 'chat_id' | 'text'>): Promise<Message>;
    reply_markdown(text: string, extra?: Omit<SendMessageParams, 'chat_id' | 'text'>): Promise<Message>;
    /** Sends a rich message (tables, buttons, ...). A string is treated as `html`. */
    reply_rich(rich_message: string | InputRichMessage, extra?: Omit<SendRichMessageParams, 'chat_id' | 'rich_message'>): Promise<Message>;
    /** Splits plain text into <= 4096-char chunks and sends them in order. No parse_mode splitting awareness. */
    reply_long(text: string, extra?: Omit<SendMessageParams, 'chat_id' | 'text'>, limit?: number): Promise<Message[]>;
    reply_photo(photo: string | InputFile, extra?: Omit<SendPhotoParams, 'chat_id' | 'photo'>): Promise<Message>;
    reply_document(document: string | InputFile, extra?: Omit<SendDocumentParams, 'chat_id' | 'document'>): Promise<Message>;
    reply_video(video: string | InputFile, extra?: Omit<SendVideoParams, 'chat_id' | 'video'>): Promise<Message>;
    reply_media_group(media: SendMediaGroupParams['media'], extra?: Omit<SendMediaGroupParams, 'chat_id' | 'media'>): Promise<Message[]>;
    reply_location(latitude: number, longitude: number, extra?: Omit<SendLocationParams, 'chat_id' | 'latitude' | 'longitude'>): Promise<Message>;
    /** Sends a chat action (`typing`, `upload_photo`, ...). */
    chat_action(action: 'typing' | 'upload_photo' | 'record_video' | 'upload_video' | 'record_voice' | 'upload_voice' | 'upload_document' | 'choose_sticker' | 'find_location' | 'record_video_note' | 'upload_video_note' | (string & {})): Promise<boolean>;
    /** Edits the callback's message (or the source message), text and optionally markup. */
    edit(text: string, extra?: Omit<EditMessageTextParams, 'chat_id' | 'message_id' | 'inline_message_id' | 'text'>): Promise<Message | boolean>;
    edit_html(text: string, extra?: Omit<EditMessageTextParams, 'chat_id' | 'message_id' | 'inline_message_id' | 'text'>): Promise<Message | boolean>;
    /** Replaces the inline keyboard of the editable message. Omit the markup to remove it. */
    edit_markup(reply_markup?: InlineKeyboardMarkup, extra?: Omit<EditMessageReplyMarkupParams, 'chat_id' | 'message_id' | 'inline_message_id' | 'reply_markup'>): Promise<Message | boolean>;
    /** Deletes the source message. Returns false when the update has no deletable message. */
    delete_message(): Promise<boolean>;
    /** Answers the callback query. Returns false when this is not a callback update. */
    answer(text?: string, extra?: Omit<AnswerCallbackQueryParams, 'callback_query_id' | 'text'>): Promise<boolean>;
    /** Sets a reaction on the source message. A bare string is treated as an emoji reaction. */
    react(reaction: ReactionType[] | ReactionType | string): Promise<boolean>;
    /** Per-chat/per-user state stored in tgcloud `kv` (default) or `cache`. */
    session<T extends object = Record<string, unknown>>(name_or_options?: string | SessionOptions<T>, options?: SessionOptions<T>): SessionStore<T>;
}
