export declare function is_valid_storage_key(key: string): boolean;
/** 32-bit FNV-1a, 8 hex chars. Used to keep sanitized keys collision-resistant. */
export declare function fnv1a_hex(input: string): string;
export declare function safe_key_part(value: string | number): string;
/** Builds a valid kv/cache key from arbitrary parts: `prefix:part:part`. */
export declare function storage_key(prefix: string, ...parts: Array<string | number | null | undefined>): string;
