// tgcloud kv/cache keys: 1-128 chars from [A-Za-z0-9_-.:/].
const KEY_CHARS = /^[A-Za-z0-9_\-.:/]{1,128}$/;
const SAFE_CHAR = /[A-Za-z0-9_-]/;

export function is_valid_storage_key(key: string): boolean {
  return KEY_CHARS.test(key);
}

/** 32-bit FNV-1a, 8 hex chars. Used to keep sanitized keys collision-resistant. */
export function fnv1a_hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function safe_key_part(value: string | number): string {
  const text = String(value);
  let out = '';
  for (const ch of text) out += SAFE_CHAR.test(ch) ? ch : '_';
  if (out.length === 0) return '_';
  if (out.length <= 48 && out === text) return out;
  return `${out.slice(0, 39)}_${fnv1a_hex(text)}`;
}

/** Builds a valid kv/cache key from arbitrary parts: `prefix:part:part`. */
export function storage_key(prefix: string, ...parts: Array<string | number | null | undefined>): string {
  const clean = [prefix, ...parts.filter((p) => p !== null && p !== undefined && p !== '')].map((p) =>
    safe_key_part(p as string | number),
  );
  const key = clean.join(':');
  if (key.length <= 128) return key;
  return `${key.slice(0, 119)}_${fnv1a_hex(key)}`;
}
