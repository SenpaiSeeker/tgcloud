import type {
  BotApi,
  AnswerCallbackQueryParams,
  EditMessageReplyMarkupParams,
  EditMessageTextParams,
  SendDocumentParams,
  SendLocationParams,
  SendMediaGroupParams,
  SendMessageParams,
  SendPhotoParams,
  SendRichMessageParams,
  SendVideoParams,
} from './telegram/methods_generated.ts';
import type {
  CallbackQuery,
  Chat,
  InlineKeyboardMarkup,
  InputRichMessage,
  Message,
  ReactionType,
  Update,
  User,
} from './telegram/types_generated.ts';
import type { InputFile } from 'sdk';
import type { Runtime } from './runtime.ts';
import type { TgHandlerContext, UpdateType } from './types.ts';
import { TgError } from './types.ts';
import { parse_command, type CommandInfo } from './command.ts';
import { split_text } from './format.ts';
import { session_store, type SessionOptions, type SessionStore } from './session.ts';

const MESSAGE_UPDATE_TYPES: ReadonlySet<string> = new Set([
  'message',
  'edited_message',
  'channel_post',
  'edited_channel_post',
  'business_message',
  'edited_business_message',
  'guest_message',
]);

/** Fields we reach into on arbitrary update payloads. */
interface PayloadShape {
  from?: User;
  user?: User;
  chat?: Chat;
  data?: string;
  message?: unknown;
  text?: string;
  caption?: string;
  message_id?: number;
  date?: number;
}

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
export class Context<T = unknown> {
  readonly type: UpdateType;
  readonly payload: T;
  readonly runtime: Runtime;
  readonly update?: Update;
  readonly tg_ctx?: TgHandlerContext;
  /** Per-invocation scratch space shared by middleware and handlers. */
  readonly state: Record<string, unknown> = {};
  /** Parsed `/command` for message updates. */
  readonly command?: CommandInfo;

  constructor(init: ContextInit<T>) {
    this.type = init.type;
    this.payload = init.payload;
    this.runtime = init.runtime;
    this.update = init.update;
    this.tg_ctx = init.tg_ctx;
    this.command = parse_command(this.text);
  }

  get api(): BotApi {
    return this.runtime.api;
  }

  /** The incoming message for message-like updates, or the accessible callback message. */
  get message(): Message | undefined {
    return this.source_message();
  }

  source_message(): Message | undefined {
    if (MESSAGE_UPDATE_TYPES.has(this.type)) return this.payload as unknown as Message;
    const cb = this.callback_query;
    if (cb?.message) {
      const msg = cb.message as Partial<Message> & { date?: number };
      if (msg.chat && typeof msg.message_id === 'number' && msg.date !== 0) return msg as Message;
    }
    return undefined;
  }

  get callback_query(): CallbackQuery | undefined {
    return this.type === 'callback_query' ? (this.payload as unknown as CallbackQuery) : undefined;
  }

  get from(): User | undefined {
    const p = this.payload as unknown as PayloadShape | null;
    return p?.from ?? p?.user;
  }

  get chat(): Chat | undefined {
    const p = this.payload as unknown as PayloadShape | null;
    if (p?.chat) return p.chat;
    const cb = this.callback_query;
    const msg = cb?.message as { chat?: Chat } | undefined;
    return msg?.chat;
  }

  get chat_id(): number | undefined {
    return this.chat?.id;
  }

  get user_id(): number | undefined {
    return this.from?.id;
  }

  get text(): string | undefined {
    return this.source_message()?.text;
  }

  get caption(): string | undefined {
    return this.source_message()?.caption;
  }

  /** Raw callback data for `callback_query` updates. */
  get data(): string | undefined {
    return this.callback_query?.data;
  }

  /** Arguments after `/command` (message updates only). */
  get args(): string | undefined {
    return this.command?.args;
  }

  /** Arguments set by `bot.callback(prefix, ...)`: the remainder after the prefix. */
  get callback_rest(): string | undefined {
    return this.state.callback_rest as string | undefined;
  }

  /** Arguments set by `bot.callback(prefix, ...)`, split on `:` and URI-decoded. */
  get callback_parts(): string[] {
    const rest = this.callback_rest;
    if (!rest) return [];
    return rest.split(':').map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  }

  /** Regex match set by `bot.callback(/re/, ...)` or `bot.hears(/re/, ...)`. */
  get callback_match(): RegExpExecArray | undefined {
    return this.state.callback_match as RegExpExecArray | undefined;
  }

  get hears_match(): RegExpExecArray | undefined {
    return this.state.hears_match as RegExpExecArray | undefined;
  }

  private require_chat_id(): number | string {
    const chat_id = this.chat_id;
    if (chat_id === undefined) throw new TgError('NO_CHAT', 'This update has no chat to reply to');
    return chat_id;
  }

  private edit_target():
    | { chat_id: number | string; message_id: number }
    | { inline_message_id: string }
    | undefined {
    const cb = this.callback_query;
    if (cb) {
      if (cb.inline_message_id) return { inline_message_id: cb.inline_message_id };
      const msg = cb.message as { chat?: Chat; message_id?: number } | undefined;
      if (msg?.chat && typeof msg.message_id === 'number') {
        return { chat_id: msg.chat.id, message_id: msg.message_id };
      }
    }
    const msg = this.source_message();
    if (msg) return { chat_id: msg.chat.id, message_id: msg.message_id };
    return undefined;
  }

  // ------------------------------------------------------------------ sending

  /** Sends a message to the update's chat. */
  async reply(text: string, extra: Omit<SendMessageParams, 'chat_id' | 'text'> = {}): Promise<Message> {
    return this.api.sendMessage({ ...extra, chat_id: this.require_chat_id(), text });
  }

  reply_html(text: string, extra: Omit<SendMessageParams, 'chat_id' | 'text'> = {}): Promise<Message> {
    return this.reply(text, { ...extra, parse_mode: 'HTML' });
  }

  reply_markdown(text: string, extra: Omit<SendMessageParams, 'chat_id' | 'text'> = {}): Promise<Message> {
    return this.reply(text, { ...extra, parse_mode: 'MarkdownV2' });
  }

  /** Sends a rich message (tables, buttons, ...). A string is treated as `html`. */
  async reply_rich(
    rich_message: string | InputRichMessage,
    extra: Omit<SendRichMessageParams, 'chat_id' | 'rich_message'> = {},
  ): Promise<Message> {
    const payload: InputRichMessage = typeof rich_message === 'string' ? { html: rich_message } : rich_message;
    return this.api.sendRichMessage({ ...extra, chat_id: this.require_chat_id(), rich_message: payload });
  }

  /** Splits plain text into <= 4096-char chunks and sends them in order. No parse_mode splitting awareness. */
  async reply_long(
    text: string,
    extra: Omit<SendMessageParams, 'chat_id' | 'text'> = {},
    limit = 4096,
  ): Promise<Message[]> {
    const chunks = split_text(text, limit);
    const sent: Message[] = [];
    for (const chunk of chunks) sent.push(await this.reply(chunk, extra));
    return sent;
  }

  async reply_photo(photo: string | InputFile, extra: Omit<SendPhotoParams, 'chat_id' | 'photo'> = {}): Promise<Message> {
    return this.api.sendPhoto({ ...extra, chat_id: this.require_chat_id(), photo });
  }

  async reply_document(
    document: string | InputFile,
    extra: Omit<SendDocumentParams, 'chat_id' | 'document'> = {},
  ): Promise<Message> {
    return this.api.sendDocument({ ...extra, chat_id: this.require_chat_id(), document });
  }

  async reply_video(video: string | InputFile, extra: Omit<SendVideoParams, 'chat_id' | 'video'> = {}): Promise<Message> {
    return this.api.sendVideo({ ...extra, chat_id: this.require_chat_id(), video });
  }

  async reply_media_group(
    media: SendMediaGroupParams['media'],
    extra: Omit<SendMediaGroupParams, 'chat_id' | 'media'> = {},
  ): Promise<Message[]> {
    return this.api.sendMediaGroup({ ...extra, chat_id: this.require_chat_id(), media });
  }

  async reply_location(
    latitude: number,
    longitude: number,
    extra: Omit<SendLocationParams, 'chat_id' | 'latitude' | 'longitude'> = {},
  ): Promise<Message> {
    return this.api.sendLocation({ ...extra, chat_id: this.require_chat_id(), latitude, longitude });
  }

  /** Sends a chat action (`typing`, `upload_photo`, ...). */
  async chat_action(
    action: 'typing' | 'upload_photo' | 'record_video' | 'upload_video' | 'record_voice' | 'upload_voice' | 'upload_document' | 'choose_sticker' | 'find_location' | 'record_video_note' | 'upload_video_note' | (string & {}),
  ): Promise<boolean> {
    return this.api.sendChatAction({ chat_id: this.require_chat_id(), action });
  }

  // ------------------------------------------------------------------ editing

  /** Edits the callback's message (or the source message), text and optionally markup. */
  async edit(
    text: string,
    extra: Omit<EditMessageTextParams, 'chat_id' | 'message_id' | 'inline_message_id' | 'text'> = {},
  ): Promise<Message | boolean> {
    const target = this.edit_target();
    if (!target) throw new TgError('NO_EDIT_TARGET', 'This update has no editable message');
    return this.api.editMessageText({ ...extra, ...target, text });
  }

  edit_html(
    text: string,
    extra: Omit<EditMessageTextParams, 'chat_id' | 'message_id' | 'inline_message_id' | 'text'> = {},
  ): Promise<Message | boolean> {
    return this.edit(text, { ...extra, parse_mode: 'HTML' });
  }

  /** Replaces the inline keyboard of the editable message. Omit the markup to remove it. */
  async edit_markup(
    reply_markup?: InlineKeyboardMarkup,
    extra: Omit<EditMessageReplyMarkupParams, 'chat_id' | 'message_id' | 'inline_message_id' | 'reply_markup'> = {},
  ): Promise<Message | boolean> {
    const target = this.edit_target();
    if (!target) throw new TgError('NO_EDIT_TARGET', 'This update has no editable message');
    return this.api.editMessageReplyMarkup({
      ...extra,
      ...target,
      ...(reply_markup ? { reply_markup } : {}),
    });
  }

  /** Deletes the source message. Returns false when the update has no deletable message. */
  async delete_message(): Promise<boolean> {
    const msg = this.source_message();
    if (!msg) return false;
    try {
      return await this.api.deleteMessage({ chat_id: msg.chat.id, message_id: msg.message_id });
    } catch (err) {
      if (is_message_gone(err)) return true;
      throw err;
    }
  }

  // ------------------------------------------------------------------ callbacks & reactions

  /** Answers the callback query. Returns false when this is not a callback update. */
  async answer(
    text?: string,
    extra: Omit<AnswerCallbackQueryParams, 'callback_query_id' | 'text'> = {},
  ): Promise<boolean> {
    const cb = this.callback_query;
    if (!cb) return false;
    return this.api.answerCallbackQuery({
      ...extra,
      ...(text !== undefined ? { text } : {}),
      callback_query_id: cb.id,
    });
  }

  /** Sets a reaction on the source message. A bare string is treated as an emoji reaction. */
  async react(reaction: ReactionType[] | ReactionType | string): Promise<boolean> {
    const msg = this.source_message();
    if (!msg) return false;
    const list: ReactionType[] =
      typeof reaction === 'string'
        ? [{ type: 'emoji', emoji: reaction }]
        : Array.isArray(reaction)
          ? reaction
          : [reaction];
    return this.api.setMessageReaction({ chat_id: msg.chat.id, message_id: msg.message_id, reaction: list });
  }

  // ------------------------------------------------------------------ sessions

  /** Per-chat/per-user state stored in tgcloud `kv` (default) or `cache`. */
  session<T extends object = Record<string, unknown>>(
    name_or_options?: string | SessionOptions<T>,
    options: SessionOptions<T> = {},
  ): SessionStore<T> {
    const opts: SessionOptions<T> =
      typeof name_or_options === 'string' ? { ...options, name: name_or_options } : (name_or_options ?? {});
    return session_store<T>(
      { runtime: this.runtime, chat_id: this.chat_id, user_id: this.user_id },
      opts,
    );
  }
}

function is_message_gone(err: unknown): boolean {
  const e = err as { code?: number; description?: string } | null;
  if (!e || typeof e !== 'object') return false;
  if (e.code !== 400) return false;
  const description = String(e.description ?? '').toLowerCase();
  return description.includes('message to delete not found') || description.includes('message can\'t be deleted');
}
