import { storage_key } from './keys.js';
export class SessionStore {
    key;
    storage;
    ttl;
    default_factory;
    constructor(storage, key, options = {}) {
        this.storage = storage;
        this.key = key;
        this.ttl = options.ttl;
        this.default_factory = options.default;
    }
    async get() {
        const value = await this.storage.get(this.key);
        if (value === null || value === undefined) {
            return this.default_factory ? this.default_factory() : {};
        }
        return value;
    }
    /** Raw read: the stored value or null when the key does not exist (no default factory). */
    async peek() {
        return this.storage.get(this.key);
    }
    async has() {
        return (await this.peek()) !== null;
    }
    async set(value) {
        await this.storage.set(this.key, value, this.ttl !== undefined ? { ttl: this.ttl } : undefined);
    }
    /** Loads the value, lets `fn` mutate it (or return a replacement), saves it, returns the result. */
    async update(fn) {
        const draft = await this.get();
        const result = await fn(draft);
        const next = (result === undefined ? draft : result);
        await this.set(next);
        return next;
    }
    async patch(partial) {
        return this.update((draft) => {
            Object.assign(draft, partial);
        });
    }
    /** Returns true if a stored key existed. */
    async clear() {
        return this.storage.delete(this.key);
    }
}
export function session_store(subject, options = {}) {
    const scope = options.scope ?? 'chat_user';
    const kind = options.storage ?? 'kv';
    const name = options.name ?? 'default';
    const ids = [];
    if (scope === 'chat')
        ids.push(subject.chat_id ?? subject.user_id);
    else if (scope === 'user')
        ids.push(subject.user_id ?? subject.chat_id);
    else
        ids.push(subject.chat_id, subject.user_id);
    const key = storage_key('sess', name, ...ids.map((id) => id ?? 'x'));
    return new SessionStore(subject.runtime[kind], key, { ttl: options.ttl, default: options.default });
}
