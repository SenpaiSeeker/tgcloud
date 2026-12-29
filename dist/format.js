// Formatting helpers for Telegram HTML / MarkdownV2 parse modes, text splitting, truncation.
const HTML_RE = /[&<>"']/g;
const HTML_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};
export function escape_html(text) {
    return String(text).replace(HTML_RE, (ch) => HTML_MAP[ch] ?? ch);
}
export function escape_markdown_v2(text) {
    return String(text).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}
export function escape_markdown_v2_url(url) {
    return String(url).replace(/[)\\]/g, '\\$&');
}
const RAW = Symbol('tgcloud-bot.raw_html');
/** Marks an already-safe HTML string so the `html` tag does not escape it again. */
export function raw(value) {
    return { [RAW]: true, value };
}
function is_raw(value) {
    return typeof value === 'object' && value !== null && RAW in value;
}
function render_value(value) {
    if (value === null || value === undefined || value === false)
        return '';
    if (is_raw(value))
        return value.value;
    if (Array.isArray(value))
        return value.map(render_value).join('');
    return escape_html(String(value));
}
/**
 * Safe HTML template tag. Interpolated values are HTML-escaped; wrap trusted HTML
 * fragments in `raw(...)` (the helpers below already return safe HTML).
 *
 *   html`<b>${name}</b> has ${count} new ${html`<i>${"message"}</i>`}` // nested html gets escaped unless raw()
 */
export function html(strings, ...values) {
    let out = strings[0] ?? '';
    for (let i = 0; i < values.length; i++) {
        out += render_value(values[i]) + (strings[i + 1] ?? '');
    }
    return out;
}
export const bold = (text) => `<b>${escape_html(text)}</b>`;
export const italic = (text) => `<i>${escape_html(text)}</i>`;
export const underline = (text) => `<u>${escape_html(text)}</u>`;
export const strikethrough = (text) => `<s>${escape_html(text)}</s>`;
export const spoiler = (text) => `<tg-spoiler>${escape_html(text)}</tg-spoiler>`;
export const code = (text) => `<code>${escape_html(text)}</code>`;
export function pre(text, language) {
    if (!language)
        return `<pre>${escape_html(text)}</pre>`;
    return `<pre><code class="language-${escape_html(language)}">${escape_html(text)}</code></pre>`;
}
export function link(text, url) {
    return `<a href="${escape_html(url)}">${escape_html(text)}</a>`;
}
/** HTML mention that works for users without a username. */
export function mention(user, text) {
    const label = text ?? user.first_name ?? user.username ?? String(user.id);
    return `<a href="tg://user?id=${user.id}">${escape_html(label)}</a>`;
}
function is_high_surrogate(code) {
    return code >= 0xd800 && code <= 0xdbff;
}
/** Splits plain text into chunks of at most `limit` UTF-16 units, preferring paragraph/line/space breaks. */
export function split_text(text, limit = 4096) {
    if (!Number.isInteger(limit) || limit < 1)
        throw new RangeError('limit must be a positive integer');
    if (text.length <= limit)
        return text.length === 0 ? [] : [text];
    const chunks = [];
    let rest = text;
    let guard = 0;
    while (rest.length > limit && guard++ < 100_000) {
        let cut = limit;
        for (const sep of ['\n\n', '\n', ' ']) {
            const idx = rest.lastIndexOf(sep, limit);
            if (idx >= Math.floor(limit * 0.5)) {
                cut = idx;
                break;
            }
        }
        if (is_high_surrogate(rest.charCodeAt(cut - 1)))
            cut -= 1;
        if (cut <= 0)
            cut = Math.min(limit, rest.length);
        const chunk = rest.slice(0, cut);
        rest = rest.slice(cut).replace(/^[ \n]+/, '');
        if (chunk.trim().length > 0)
            chunks.push(chunk);
    }
    if (rest.length > 0)
        chunks.push(rest);
    return chunks;
}
export function truncate(text, max, ellipsis = '…') {
    if (text.length <= max)
        return text;
    if (max <= ellipsis.length)
        return ellipsis.slice(0, Math.max(0, max));
    let cut = max - ellipsis.length;
    if (is_high_surrogate(text.charCodeAt(cut - 1)))
        cut -= 1;
    return text.slice(0, cut) + ellipsis;
}
