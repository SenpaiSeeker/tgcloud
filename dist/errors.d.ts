export interface BotApiErrorLike {
    code: number;
    description?: string;
    method?: string;
    parameters?: Record<string, unknown>;
}
export declare function is_bot_api_error(err: unknown): err is Error & BotApiErrorLike;
/** Seconds Telegram asks us to wait (429 flood control), or null. */
export declare function get_retry_after(err: unknown): number | null;
export declare function is_flood_wait(err: unknown): boolean;
export declare function is_blocked_by_user(err: unknown): boolean;
/** Chat id after a group was upgraded to a supergroup (400 migrate_to_chat_id), or null. */
export declare function get_migrate_to_chat_id(err: unknown): number | null;
export declare function error_message(err: unknown): string;
export type SafeResult<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    error: unknown;
};
/** Calls `fn`, capturing any error instead of throwing. */
export declare function safe_call<T>(fn: () => Promise<T>): Promise<SafeResult<T>>;
/** Retries a Bot API call on 429 by rescheduling is NOT possible in-request (no timers) — use this only for transient non-429 errors. */
export declare function with_retries<T>(fn: () => Promise<T>, options?: {
    attempts?: number;
    retry_on?: (err: unknown) => boolean;
}): Promise<T>;
