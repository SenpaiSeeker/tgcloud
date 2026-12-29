import { TgError } from './types.js';
/** UTF-8 byte length without relying on TextEncoder. */
export function utf8_length(text) {
    let bytes = 0;
    for (let i = 0; i < text.length; i++) {
        const code = text.codePointAt(i) ?? 0;
        if (code > 0xffff)
            i++;
        bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
    }
    return bytes;
}
/** Telegram caps `callback_data` at 64 bytes. Returns the data unchanged or throws. */
export function assert_callback_data(data) {
    const bytes = utf8_length(data);
    if (bytes > 64) {
        throw new TgError('CALLBACK_DATA_TOO_LONG', `callback_data is ${bytes} bytes (max 64): ${data.slice(0, 40)}...`);
    }
    return data;
}
/**
 * Packs a namespace and parts into callback data: `ns:part1:part2`.
 * Each part is URI-encoded so colons and arbitrary characters survive.
 */
export function callback_data(namespace, ...parts) {
    if (!namespace)
        throw new TgError('CALLBACK_DATA', 'namespace must not be empty');
    const data = [encodeURIComponent(namespace), ...parts.map((p) => encodeURIComponent(String(p)))].join(':');
    return assert_callback_data(data);
}
export function parse_callback_data(data) {
    const [raw_ns = '', ...raw_parts] = data.split(':');
    const decode = (s) => {
        try {
            return decodeURIComponent(s);
        }
        catch {
            return s;
        }
    };
    return { namespace: decode(raw_ns), parts: raw_parts.map(decode) };
}
export function inline_button(text, data, options = {}) {
    return { ...options, text, callback_data: assert_callback_data(data) };
}
export function url_button(text, url, options = {}) {
    return { ...options, text, url };
}
export function web_app_button(text, url, options = {}) {
    return { ...options, text, web_app: { url } };
}
export function switch_inline_button(text, query = '', options = {}) {
    return { ...options, text, switch_inline_query: query };
}
export function switch_inline_current_button(text, query = '', options = {}) {
    return { ...options, text, switch_inline_query_current_chat: query };
}
export function copy_button(text, text_to_copy, options = {}) {
    const copy_text = { text: text_to_copy };
    return { ...options, text, copy_text };
}
/** Builds an inline keyboard from rows of buttons. */
export function inline_keyboard(rows) {
    return { inline_keyboard: rows };
}
export function reply_button(text, options = {}) {
    return { ...options, text };
}
/** Builds a reply keyboard; string entries become plain text buttons. */
export function reply_keyboard(rows, options = {}) {
    return {
        ...options,
        keyboard: rows.map((row) => row.map((b) => (typeof b === 'string' ? { text: b } : b))),
    };
}
export function remove_keyboard(selective) {
    return selective === undefined ? { remove_keyboard: true } : { remove_keyboard: true, selective };
}
export function force_reply(input_field_placeholder, selective) {
    return {
        force_reply: true,
        ...(input_field_placeholder !== undefined ? { input_field_placeholder } : {}),
        ...(selective !== undefined ? { selective } : {}),
    };
}
