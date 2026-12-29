import type { KeyValueStore, Runtime } from './runtime.js';
export type SessionScope = 'chat' | 'user' | 'chat_user';
export type SessionStorageKind = 'kv' | 'cache';
export interface SessionOptions<T extends object = Record<string, unknown>> {
    /** Namespace for this session, e.g. `profile` or `wizard`. Default `default`. */
    name?: string;
    /** Seconds until the key expires. kv max 30 days; cache max 30 days. */
    ttl?: number;
    /** Which ids form the key. Default `chat_user`. */
    scope?: SessionScope;
    /** `kv` (durable, default) or `cache` (fast, may be evicted). */
    storage?: SessionStorageKind;
    /** Factory for the initial value when the key is missing. */
    default?: () => T;
}
export declare class SessionStore<T extends object = Record<string, unknown>> {
    readonly key: string;
    private readonly storage;
    private readonly ttl?;
    private readonly default_factory?;
    constructor(storage: KeyValueStore, key: string, options?: {
        ttl?: number;
        default?: () => T;
    });
    get(): Promise<T>;
    /** Raw read: the stored value or null when the key does not exist (no default factory). */
    peek(): Promise<T | null>;
    has(): Promise<boolean>;
    set(value: T): Promise<void>;
    /** Loads the value, lets `fn` mutate it (or return a replacement), saves it, returns the result. */
    update(fn: (draft: T) => T | void | Promise<T | void>): Promise<T>;
    patch(partial: Partial<T>): Promise<T>;
    /** Returns true if a stored key existed. */
    clear(): Promise<boolean>;
}
export interface SessionSubject {
    runtime: Pick<Runtime, 'kv' | 'cache'>;
    chat_id?: number;
    user_id?: number;
}
export declare function session_store<T extends object = Record<string, unknown>>(subject: SessionSubject, options?: SessionOptions<T>): SessionStore<T>;
