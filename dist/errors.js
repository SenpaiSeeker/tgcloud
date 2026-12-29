// Helpers for errors thrown by tgcloud's `api` (BotApiError), `tasks` (TaskError), kv/cache and friends.
export function is_bot_api_error(err) {
    if (typeof err !== 'object' || err === null)
        return false;
    const e = err;
    return typeof e.code === 'number' && typeof e.description === 'string';
}
/** Seconds Telegram asks us to wait (429 flood control), or null. */
export function get_retry_after(err) {
    if (!is_bot_api_error(err))
        return null;
    const value = err.parameters?.retry_after;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export function is_flood_wait(err) {
    return is_bot_api_error(err) && err.code === 429 && get_retry_after(err) !== null;
}
export function is_blocked_by_user(err) {
    if (!is_bot_api_error(err) || err.code !== 403)
        return false;
    return /blocked|deactivated|not found/i.test(err.description ?? '');
}
/** Chat id after a group was upgraded to a supergroup (400 migrate_to_chat_id), or null. */
export function get_migrate_to_chat_id(err) {
    if (!is_bot_api_error(err))
        return null;
    const value = err.parameters?.migrate_to_chat_id;
    return typeof value === 'number' ? value : null;
}
export function error_message(err) {
    if (err instanceof Error)
        return err.message;
    if (typeof err === 'string')
        return err;
    try {
        return JSON.stringify(err);
    }
    catch {
        return String(err);
    }
}
/** Calls `fn`, capturing any error instead of throwing. */
export async function safe_call(fn) {
    try {
        return { ok: true, value: await fn() };
    }
    catch (error) {
        return { ok: false, error };
    }
}
/** Retries a Bot API call on 429 by rescheduling is NOT possible in-request (no timers) — use this only for transient non-429 errors. */
export async function with_retries(fn, options = {}) {
    const attempts = Math.max(1, options.attempts ?? 3);
    let last_error;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await fn();
        }
        catch (err) {
            last_error = err;
            const retryable = options.retry_on ? options.retry_on(err) : is_bot_api_error(err) && err.code >= 500;
            if (!retryable || attempt === attempts)
                throw err;
        }
    }
    throw last_error;
}
