import type { BotApi } from './telegram/methods.generated.js';
/** Options accepted by `kv.get` / `kv.getMany` (consistent reads are rate-limited). */
export interface KvGetOptions {
    consistent?: boolean;
    bigint?: boolean;
}
export interface KvSetOptions {
    ttl?: number;
}
/** The subset of tgcloud's `kv` / `cache` API this library talks to. */
export interface KeyValueStore {
    get<T = unknown>(key: string, options?: KvGetOptions): Promise<T | null>;
    getMany<T = unknown>(keys: string[], options?: {
        bigint?: boolean;
    }): Promise<Array<T | null>>;
    set(key: string, value: unknown, options?: KvSetOptions): Promise<void>;
    add(key: string, value: unknown, options?: KvSetOptions): Promise<boolean>;
    replace(key: string, value: unknown, options?: KvSetOptions): Promise<boolean>;
    delete(key: string): Promise<boolean>;
    incr(key: string, delta?: number, options?: KvSetOptions & {
        create?: boolean;
    }): Promise<number | null>;
    decr(key: string, delta?: number): Promise<number | null>;
    compareAndSwap(key: string, expected: unknown, value: unknown, options?: KvSetOptions): Promise<{
        ok: boolean;
        value: unknown;
    }>;
}
export interface EnqueueOptions {
    /** Delay in seconds. */
    delay?: number;
    /** Run at this unix time (seconds) or `Date`. Max 24 hours ahead. */
    at?: number | Date;
}
export interface TasksClient {
    enqueue(name: string, input?: object, options?: EnqueueOptions): Promise<void>;
}
export interface FetchResponse {
    readonly status: number;
    readonly statusText: string;
    readonly ok: boolean;
    readonly url: string;
    readonly headers: {
        get(name: string): string | null;
        has?(name: string): boolean;
    };
    json<T = unknown>(): Promise<T>;
    text(): Promise<string>;
    readonly body?: AsyncIterable<Uint8Array>;
}
export interface FetchInit {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Uint8Array | unknown;
}
export type FetchLike = (url: string, init?: FetchInit) => Promise<FetchResponse>;
/**
 * Everything the library needs from the tgcloud runtime. On the platform you get
 * one from `create_tgcloud_runtime()`; in tests you pass your own.
 */
export interface Runtime {
    api: BotApi;
    kv: KeyValueStore;
    cache: KeyValueStore;
    tasks?: TasksClient;
    fetch?: FetchLike;
    /** Current unix time in seconds. */
    now(): number;
}
