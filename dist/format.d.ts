export declare function escape_html(text: string): string;
export declare function escape_markdown_v2(text: string): string;
export declare function escape_markdown_v2_url(url: string): string;
declare const RAW: unique symbol;
export interface RawHtml {
    readonly [RAW]: true;
    readonly value: string;
}
/** Marks an already-safe HTML string so the `html` tag does not escape it again. */
export declare function raw(value: string): RawHtml;
/**
 * Safe HTML template tag. Interpolated values are HTML-escaped; wrap trusted HTML
 * fragments in `raw(...)` (the helpers below already return safe HTML).
 *
 *   html`<b>${name}</b> has ${count} new ${html`<i>${"message"}</i>`}` // nested html gets escaped unless raw()
 */
export declare function html(strings: TemplateStringsArray, ...values: unknown[]): string;
export declare const bold: (text: string) => string;
export declare const italic: (text: string) => string;
export declare const underline: (text: string) => string;
export declare const strikethrough: (text: string) => string;
export declare const spoiler: (text: string) => string;
export declare const code: (text: string) => string;
export declare function pre(text: string, language?: string): string;
export declare function link(text: string, url: string): string;
export interface MentionUser {
    id: number;
    first_name?: string;
    username?: string;
}
/** HTML mention that works for users without a username. */
export declare function mention(user: MentionUser, text?: string): string;
/** Splits plain text into chunks of at most `limit` UTF-16 units, preferring paragraph/line/space breaks. */
export declare function split_text(text: string, limit?: number): string[];
export declare function truncate(text: string, max: number, ellipsis?: string): string;
export {};
