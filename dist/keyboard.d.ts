import type { ForceReply, InlineKeyboardButton, InlineKeyboardMarkup, KeyboardButton, ReplyKeyboardMarkup, ReplyKeyboardRemove } from './telegram/types.generated.js';
/** UTF-8 byte length without relying on TextEncoder. */
export declare function utf8_length(text: string): number;
/** Telegram caps `callback_data` at 64 bytes. Returns the data unchanged or throws. */
export declare function assert_callback_data(data: string): string;
/**
 * Packs a namespace and parts into callback data: `ns:part1:part2`.
 * Each part is URI-encoded so colons and arbitrary characters survive.
 */
export declare function callback_data(namespace: string, ...parts: Array<string | number>): string;
export declare function parse_callback_data(data: string): {
    namespace: string;
    parts: string[];
};
export declare function inline_button(text: string, data: string, options?: Omit<InlineKeyboardButton, 'text' | 'callback_data'>): InlineKeyboardButton;
export declare function url_button(text: string, url: string, options?: Omit<InlineKeyboardButton, 'text' | 'url'>): InlineKeyboardButton;
export declare function web_app_button(text: string, url: string, options?: Omit<InlineKeyboardButton, 'text' | 'web_app'>): InlineKeyboardButton;
export declare function switch_inline_button(text: string, query?: string, options?: Omit<InlineKeyboardButton, 'text' | 'switch_inline_query'>): InlineKeyboardButton;
export declare function switch_inline_current_button(text: string, query?: string, options?: Omit<InlineKeyboardButton, 'text' | 'switch_inline_query_current_chat'>): InlineKeyboardButton;
export declare function copy_button(text: string, text_to_copy: string, options?: Omit<InlineKeyboardButton, 'text' | 'copy_text'>): InlineKeyboardButton;
/** Builds an inline keyboard from rows of buttons. */
export declare function inline_keyboard(rows: InlineKeyboardButton[][]): InlineKeyboardMarkup;
export declare function reply_button(text: string, options?: Omit<KeyboardButton, 'text'>): KeyboardButton;
/** Builds a reply keyboard; string entries become plain text buttons. */
export declare function reply_keyboard(rows: Array<Array<KeyboardButton | string>>, options?: Omit<ReplyKeyboardMarkup, 'keyboard'>): ReplyKeyboardMarkup;
export declare function remove_keyboard(selective?: boolean): ReplyKeyboardRemove;
export declare function force_reply(input_field_placeholder?: string, selective?: boolean): ForceReply;
