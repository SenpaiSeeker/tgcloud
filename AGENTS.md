# AGENTS.md — tgcloud-bot

Panduan orientasi untuk coding agent yang bekerja di repo ini. Baca seluruhnya sebelum mengubah kode. Dokumen ini menjelaskan **apa** repo ini, **kenapa** arsitekturnya begini, **di mana** semuanya berada, dan **aturan** yang tidak boleh dilanggar.

---

## 1. TL;DR

- Repo ini adalah **library TypeScript untuk bot Telegram di Telegram Serverless (tgcloud)** sekaligus **bot contoh siap deploy** dan **package npm `tgcloud-bot`** dengan CLI `tgcloud-bot sync`.
- Ada **dua build berbeda** dari source yang sama:
  1. `npm run build` → `tgcloud/` (contoh bot + library, untuk `tgcloud push`; **gitignored**).
  2. `npm run build:lib` → `dist/` (package npm: JS + `.d.ts` + `sdk.d.ts`; **di-commit**, jangan hapus dari git).
- Runtime tgcloud hanya menjalankan **`.js` murni** di dalam `tgcloud/`, tanpa `node_modules`, tanpa Node builtin (`fs`, `path`, `Buffer`, timer), dan hanya bisa import modul `'sdk'` + modul relatif. Karena itu TS di-compile dulu, dan library di project lain di-vendor lewat `tgcloud-bot sync`.
- **Aturan emas:** import top-level `'sdk'` hanya boleh ada di `src/lib/tgbot/tgcloud_runtime.ts`. Modul library lain wajib *pure* (bisa jalan di Node biasa tanpa `sdk`).
- Cara verifikasi standar: `npm run check` (typecheck + build `tgcloud/` + build `dist/` + test). Saat ini **67 test**, semua harus hijau.
- Jangan edit file generated (`src/lib/tgbot/telegram/*.generated.ts`) atau `dist/` manual. Regenerate lewat script.
- Jangan commit: `tgcloud/`, `node_modules/`, `.tgcloud/`, `*.tgz`, token/credential.

---

## 2. Apa isi repo ini

Tiga peran dalam satu repo:

| Peran | Source | Output | Konsumen |
|---|---|---|---|
| Library runtime | `src/lib/tgbot/**` | `tgcloud/lib/tgbot/**` (contoh) & `dist/**` (npm) | bot tgcloud, project lain |
| Bot contoh | `src/lib/bot.ts`, `src/handlers/`, `src/tasks/`, `src/endpoints/`, `src/schema.ts` | `tgcloud/**` | Telegram via `tgcloud push` |
| Package npm + CLI | `package.json`, `bin/tgcloud-bot.mjs`, `scripts/postbuild-lib.mjs` | `dist/`, `bin/` | project tgcloud lain (`tgcloud-bot sync`) |

Spesifikasi Bot API yang di-type: **Bot API 10.5 (22 November 2026)** — 425 tipe, 194 method, di-generate dari `scripts/api.json` (sumber: PaulSonOfLars/telegram-bot-api-spec).

Versi tooling saat ini: Node v26.x (menjalankan `.ts` native via type stripping), TypeScript 7.1.x, `@tgcloud/cli` 0.3.x. `package.json` `"type": "module"`, `engines.node >= 20`.

---

## 3. Dua dunia runtime — pahami ini dulu

### 3.1 Dunia tgcloud (runtime bot)

Fakta platform yang membentuk seluruh desain library:

- Yang di-deploy hanya `.js` di dalam `tgcloud/`: `schema.js` (named export tabel DB), `lib/` (boleh subfolder), `handlers/` (**satu level**, nama = tipe update mis. `handlers/message.js`), `endpoints/` (**satu level**, nama = nama endpoint), `tasks/` (**satu level**, nama = nama task).
- Tidak ada `node_modules`; import bare seperti `'tgcloud-bot'` **tidak bisa di-resolve**. Hanya modul relatif (`./`, `../`) dan modul platform `'sdk'` (plus `'sdk/api'`, `'sdk/fetch'`, `'sdk/tasks'`, `'sdk/db'`).
- Tidak ada Node builtin: tanpa `fs`, `path`, `process`, `Buffer`, `setTimeout`/`setInterval`. Isolate menyediakan JS standar (termasuk `Uint8Array`, `TextEncoder` bila ada, `Date`, `console`, `fetch` lewat SDK) + SDK.
- Handler default export: `(payload, ctx)`; `payload` = field payload dari `Update` sesuai tipe file, `ctx.update` = `Update` lengkap.
- Task default export: `(input, ctx)`; `ctx.task` = `{ name, enqueued_at?, run_at?, schedule? }`. Task jalan **sekali**; `tasks.enqueue(name, input, { delay | at })` maksimal **24 jam** ke depan dan maksimal **10 enqueue per run**. Untuk lanjut/retry/tunda: `reschedule()` dari dalam task.
- Endpoint default export: `(input, ctx)`; `ctx.initData` sudah diverifikasi platform (Mini App).
- `api` SDK sudah di-unwrap (mengembalikan hasil langsung, bukan envelope `{ ok }`) dan melempar `BotApiError` dengan `{ code, description, method?, parameters? }`.
- `kv` / `cache`: key 1–128 karakter dari `[A-Za-z0-9_-.:/]`; value ≤ 64 KB; `ttl` 1–2.592.000 detik; operasi: `get`, `getMany`, `set`, `add`, `replace`, `delete`, `incr`, `decr`, `compareAndSwap`, `list`, `entries`. `cache` bisa di-evict.
- `tgcloud push` **tidak** build apa pun — hanya upload isi folder apa adanya. `tgcloud run <module> [args]` menjalankan modul di cloud tanpa deploy.

### 3.2 Dunia package npm / Node biasa

- `tgcloud-bot` di-install sebagai devDependency di project lain, lalu CLI menyalin library ke project itu:
  - `dist/*.js` → `<target>/tgcloud/lib/tgbot/*.js`
  - `src/lib/tgbot/*.ts` → `<target>/src/lib/tgbot/*.ts`
- `import ... from 'tgcloud-bot'` (root) = **entry murni** tanpa `sdk`, jalan di Node biasa (test/script lokal).
- `import ... from 'tgcloud-bot/tgcloud'` = entry live (`create_bot`, `create_tgcloud_runtime`, kelas error SDK); **butuh modul `'sdk'`** yang hanya ada di runtime tgcloud atau saat di-mock.
- Type-only import dari root aman; deklarasi `dist/sdk.d.ts` ikut terbawa lewat triple-slash reference di `dist/index.d.ts`.

**Konsekuensi desain:** semua modul inti (`context`, `bot`, `session`, `conversation`, `format`, dll.) tidak boleh menyentuh `sdk` atau Node builtin. Mereka hanya bicara dengan `Runtime` yang di-inject (`ctx.runtime`). Hanya `tgcloud_runtime.ts` yang mengikat `sdk` ke `Runtime`.

---

## 4. Peta repo

```
/root/tgcloud-bot
├── AGENTS.md                         dokumen ini
├── README.md                         dokumentasi user (Indonesia) + cara pasang di project lain
├── package.json                      package npm + scripts
├── package-lock.json
├── tsconfig.json                     build contoh + library → tgcloud/
├── tsconfig.build.json               build library saja → dist/ (declaration: true)
├── tgcloud.jsonc                     config tgcloud (schedules masih dikomentari)
├── .gitignore                        node_modules/, .tgcloud/, tgcloud/, *.log, *.tgz
│
├── src/
│   ├── lib/tgbot/                    ★ LIBRARY (satu-satunya bagian yang di-publish)
│   │   ├── index.ts                  barrel MURNI (tanpa sdk) — package export "."
│   │   ├── tgcloud.ts                entry LIVE: create_bot + re-export tgcloud_runtime — package export "./tgcloud"
│   │   ├── tgcloud_runtime.ts        SATU-SATUNYA import top-level 'sdk'
│   │   ├── runtime.ts                interface Runtime, KeyValueStore, TasksClient, FetchLike, dll.
│   │   ├── sdk.d.ts                  deklarasi ambient modul 'sdk' / 'sdk/api' / 'sdk/fetch' / 'sdk/tasks' / 'sdk/db'
│   │   ├── types.ts                  UpdatePayloads, UpdateType, Next, Middleware, Handler, Predicate, TgError, TaskMeta, ...
│   │   ├── context.ts                Context<T>: semua getter update + shortcut Bot API + session
│   │   ├── bot.ts                    Bot: router + middleware chain + handler(type) untuk tgcloud
│   │   ├── command.ts                parse_command, split_args, CommandInfo
│   │   ├── filters.ts                Filter predicates (chat_type, has_photo, text_matches, is_chat_admin, ...)
│   │   ├── keyboard.ts               inline/reply keyboard builder + callback_data (<=64 byte)
│   │   ├── format.ts                 escape HTML/MarkdownV2, html`` tag, bold/..., split_text, truncate
│   │   ├── session.ts                SessionStore + session_store (kv/cache, scope, ttl, default)
│   │   ├── conversation.ts           Conversation<T>: dialog linear multi-step
│   │   ├── ratelimit.ts              rate_limit middleware (atomic incr)
│   │   ├── errors.ts                 is_bot_api_error, get_retry_after, with_retries, safe_call, ...
│   │   ├── keys.ts                   storage_key, safe_key_part, fnv1a_hex, is_valid_storage_key
│   │   ├── entry.ts                  define_handler, define_task, define_endpoint, task_meta, reschedule
│   │   └── telegram/
│   │       ├── types.generated.ts    AUTO-GENERATED — 425 tipe Bot API
│   │       └── methods.generated.ts  AUTO-GENERATED — 194 method + BotApi + helper types
│   │
│   ├── lib/bot.ts                    bot contoh (pakai library, import create_bot dari ./tgbot/tgcloud.ts)
│   ├── handlers/
│   │   ├── message.ts                export default bot.handler('message')
│   │   ├── callback_query.ts         export default bot.handler('callback_query')
│   │   └── inline_query.ts           export default bot.handler('inline_query')
│   ├── tasks/remind.ts               contoh task + define_task + create_tgcloud_runtime
│   ├── endpoints/me.ts               contoh endpoint Mini App + define_endpoint
│   └── schema.ts                     placeholder schema db (komentar contoh Drizzle-like, export {})
│
├── bin/tgcloud-bot.mjs               CLI Node ESM (tidak di-compile): sync | --help | --version
├── scripts/
│   ├── api.json                      spec Bot API mentah (input generator)
│   ├── generate-types.mjs            generator → src/lib/tgbot/telegram/*.generated.ts
│   └── postbuild-lib.mjs             post-process dist/ setelah tsc -p tsconfig.build.json
├── dist/                             ★ HASIL build:lib, DI-COMMIT (JS + .d.ts + sdk.d.ts)
├── tgcloud/                          ★ HASIL build contoh, GITIGNORED (yang di-push ke tgcloud)
└── test/
    ├── setup.ts                      registerHooks: map 'sdk*' → mock_sdk.ts
    ├── mock_sdk.ts                   mock SDK (api Proxy, MemoryStore, error classes, InputFile)
    ├── helpers.ts                    factories user/chat/message/callback_query/inline_query, make_runtime
    ├── format.test.ts                escaping, html tag, formatting, split_text, truncate
    ├── command.test.ts               parse_command, split_args
    ├── keyboard.test.ts              callback_data, builder keyboard
    ├── keys-session.test.ts          keys, SessionStore, session_store scope/ttl
    ├── context.test.ts               getter Context, reply/edit/delete/react/answer, session
    ├── conversation.test.ts          alur Conversation, validasi, cancel, per-user, ttl
    ├── ratelimit.test.ts             rate_limit scope/storage/on_limited/validasi
    ├── bot.test.ts                   router, middleware, command/hears/callback, error, handler(type)
    ├── misc.test.ts                  errors, filters, entry, create_bot
    ├── compiled.test.ts              E2E terhadap tgcloud/*.js hasil compile (butuh build)
    └── package.test.ts               package.json, dist, deklarasi, CLI sync (butuh build:lib)
```

Catatan: `tgcloud/` dan `dist/` bukan source of truth. Source of truth ada di `src/`, `bin/`, `scripts/`, `package.json`.

---

## 5. Referensi modul library

Semua path di bawah relatif terhadap `src/lib/tgbot/`. Gaya: fungsi `snake_case`, tipe/class `PascalCase`.

### 5.1 `runtime.ts` — kontrak runtime

```ts
interface Runtime {
  api: BotApi;            // seluruh method Bot API 10.5, unwrapped
  kv: KeyValueStore;      // durable
  cache: KeyValueStore;   // cepat, bisa di-evict
  tasks?: TasksClient;    // opsional (beberapa runtime/test tidak punya)
  fetch?: FetchLike;      // HTTP keluar lewat platform
  now(): number;          // unix time detik
}
```

- `KeyValueStore` = subset kv/cache: `get`, `getMany`, `set`, `add`, `replace`, `delete`, `incr(key, delta?, { ttl?, create? })`, `decr`, `compareAndSwap`.
- `EnqueueOptions` = `{ delay?: number (detik) }` atau `{ at?: number | Date }`.
- `FetchLike(url, init?) → Promise<FetchResponse>` dengan `status`, `ok`, `headers.get`, `json<T>()`, `text()`, `body?: AsyncIterable<Uint8Array>`.
- Semua modul inti menerima `Runtime` lewat `Bot`/`Context`, **bukan** import global. Test meng-inject `runtime` palsu.

### 5.2 `tgcloud_runtime.ts`, `tgcloud.ts`, `index.ts`

- `tgcloud_runtime.ts` — satu-satunya file dengan `import { api, kv, cache, tasks, fetch, InputFile, BotApiError, ... } from 'sdk'`. Mengekspor ulang kelas SDK (`InputFile`, `BotApiError`, `CacheError`, `KvError`, `TaskError`, `EndpointError`) dan `create_tgcloud_runtime(): Runtime` (`now = Math.floor(Date.now()/1000)`).
- `tgcloud.ts` — `export * from './tgcloud_runtime.ts'` + `create_bot(options?: Omit<BotOptions,'runtime'>): Bot`. Ini entry yang butuh `sdk`.
- `index.ts` — barrel **pure**: `export type *` dari `types.generated.ts`, `methods.generated.ts`, `runtime.ts`; `export *` dari semua modul inti **kecuali** `tgcloud_runtime.ts` dan `tgcloud.ts`. **Jangan** menambahkan export dari dua file itu ke `index.ts`.

### 5.3 `types.ts`

- `UpdatePayloads` = mapped type `{ [K in Exclude<keyof Update, 'update_id'>]-?: NonNullable<Update[K]> }`. `UpdateType` = `keyof UpdatePayloads & string`. `PayloadOf<T>`.
- `TgHandlerContext` = `{ update?: Update; [key: string]: unknown }` (argumen kedua handler tgcloud).
- `TgDefaultHandler<T>` = `(payload: T, ctx: TgHandlerContext) => unknown | Promise<unknown>`.
- `TaskMeta` = `{ name, enqueued_at?, run_at?, schedule?: { name, time } }`; `TaskTriggerContext = { task?: TaskMeta; ... }`.
- `EndpointInitData` = `{ user?, chat?, start_param?, auth_date?, ... }`; `EndpointContext = { initData?: EndpointInitData; ... }`.
- `MaybePromise<T>`, `Next = () => Promise<boolean>`, `Middleware<T> = (ctx: Context<T>, next: Next) => unknown | Promise<unknown>`, `Handler<T> = Middleware<T>`, `Predicate<T>`.
- `TgError extends Error` dengan `readonly code: string`; `name = 'TgError'`.
- Update type baru yang perlu diketahui (10.5): `guest_message`, `widget_query`, `shared_widget_query`, `managed_bot`, `subscription`, `stopped_message_generation`, dll. — otomatis masuk `UpdatePayloads` selama ada di `Update`.

### 5.4 `context.ts`

`Context<T>` dibuat oleh `Bot.dispatch` dengan `{ type, payload, runtime, update?, tg_ctx? }`.

- Field: `type`, `payload`, `runtime`, `update?`, `tg_ctx?`, `state: Record<string, unknown>` (scratch per-invocation untuk middleware), `command?` (hasil `parse_command(ctx.text)` di constructor).
- Getter `api` → `runtime.api`.
- `message` / `source_message()`:
  - Untuk tipe di `MESSAGE_UPDATE_TYPES` (`message`, `edited_message`, `channel_post`, `edited_channel_post`, `business_message`, `edited_business_message`, `guest_message`) → `payload` itu sendiri.
  - Untuk `callback_query` → `cb.message` hanya jika punya `chat`, `message_id` number, dan `date !== 0` (pesan inaccessible punya `date: 0`).
- `callback_query` → payload hanya jika `type === 'callback_query'`.
- `from` → `payload.from ?? payload.user`. `chat` → `payload.chat ?? callback_query.message.chat`. `chat_id`, `user_id` turunan keduanya.
- `text`, `caption` dari `source_message()`; `data` dari `callback_query.data`; `args` dari `command.args`; `callback_rest` dari `state.callback_rest`; `callback_parts` = split `:` lalu `decodeURIComponent` per part (fallback raw bila decode gagal); `callback_match` dan `hears_match` dari `state`.
- Pengiriman (semua override `chat_id` setelah spread `extra`, kecuali `edit` yang menaruh target setelah `extra`):
  - `reply(text, extra?)`, `reply_html` (paksa `parse_mode: 'HTML'`), `reply_markdown` (`'MarkdownV2'`), `reply_rich(rich_message, extra?)` (`sendRichMessage`; string = `{ html }`), `reply_long(text, extra?, limit=4096)` (split via `split_text`, kirim berurutan), `reply_photo`, `reply_document`, `reply_video`, `reply_media_group`, `reply_location`, `chat_action(action)`.
  - Tanpa chat → lempar `TgError('NO_CHAT', ...)`.
- Editing: target ditentukan `edit_target()`: callback dengan `inline_message_id` → itu; callback dengan `message.chat` + `message_id` → itu; selain itu `source_message()`. `edit`, `edit_html`, `edit_markup(reply_markup?, extra?)` (tanpa markup = hapus inline keyboard). Tidak ada target → `TgError('NO_EDIT_TARGET')`.
- `delete_message()` → `false` bila tidak ada source message; error 400 "message to delete not found" / "message can't be deleted" dianggap sukses (`true`), error lain dilempar.
- `answer(text?, extra?)` → `false` bila bukan callback; selain itu `answerCallbackQuery` (text hanya disertakan jika `!== undefined`).
- `react(reaction)` → string dianggap emoji (`{ type: 'emoji', emoji }`), array/objek `ReactionType` diterima; `false` bila tidak ada source message.
- `session<T>(name_or_options?, options?)` → `session_store({ runtime, chat_id, user_id }, opts)`.

### 5.5 `bot.ts`

`Bot({ runtime, username?, on_error? })` — layer chain bergaya Koa, **terminal by default**.

- Layer = `{ match(ctx): boolean | Promise<boolean>, fn: Middleware }`, dicoba sesuai urutan registrasi. Kalau `match` lolos, `fn(ctx, next)` dijalankan. Chain lanjut **hanya jika `fn` memanggil `next()`**. `next()` di-memoize (panggilan kedua mengembalikan promise yang sama). `dispatch` mengembalikan `true` bila ada layer yang match/handled, `false` bila tidak ada.
- `use(...fn)` — layer match semua update.
- `on(type | types[], fn)` atau `on('*', fn)` — match tipe update; payload typing via `UpdatePayloads[T]`.
- `command(names, fn, { include_edited? })` — hanya untuk `MESSAGE_TYPES` (`message`, `business_message`); `include_edited` menambah `edited_message`, `edited_business_message`. Nama dinormalisasi lowercase dan tanpa `/`. Jika `bot.username` diset dan command punya mention (`/cmd@bot`), mention harus sama dengan username bot (lowercase) — mention bot lain diabaikan.
- `hears(pattern, fn)` — hanya `MESSAGE_TYPES`; string = substring case-sensitive; RegExp: `lastIndex = 0`, `exec` terhadap `ctx.text`, hasil disimpan di `ctx.state.hears_match`.
- `callback(pattern, fn)` — hanya `callback_query` dengan `data !== undefined`:
  - string `foo`: cocok `data === 'foo'` (rest `''`) atau `data` diawali `foo:` (rest setelah titik dua). String `foo:`: cocok semua yang diawali `foo:` (rest setelah prefix). Rest disimpan mentah di `ctx.state.callback_rest` (belum di-decode; `callback_parts` yang decode).
  - RegExp: `lastIndex = 0`, exec pada `data`, hasil di `ctx.state.callback_match`.
  - function: `(data, ctx) => boolean`.
- `filter(predicate, fn)` — layer generik.
- `otherwise(fn)` — fallback; disimpan terpisah dan ditempel **setelah** semua layer saat dispatch. Jadi hanya jalan jika tidak ada handler sebelumnya yang terminal.
- `catch(fn)` / `on_error` — dipanggil saat layer melempar error; default `console.error`. Error di dalam error handler di-log, tidak dilempar ulang. `dispatch` menangkap error dan tetap return `true`.
- `handler(type)` — default export untuk `handlers/<type>.js`: `(payload, tg_ctx) => dispatch(type, payload, tg_ctx)`; `ctx.update` diambil dari `tg_ctx?.update`.
- `dispatch(type, payload, tg_ctx?)` — bisa dipanggil langsung di test.

### 5.6 `conversation.ts`

`Conversation<T>(options)` — dialog linear berbasis teks di atas `SessionStore`.

- State disimpan di session `conv_<name>`: `{ step: number, data: T }`. Opsi `session` (ttl/scope/storage) diteruskan; default scope `chat_user`, storage `kv`.
- `ConversationOptions`: `name` (wajib), `steps` (minimal 1), `on_done(ctx, data)` (wajib), `cancel_commands?` (default `['cancel']`; boleh `/cancel` atau `cancel`), `on_cancel?`, `cancel_text?`, `non_text_text?` (default `'Please send text.'`), `session?`.
- `ConversationStep`: `prompt` string atau `(ctx, data) => string | void | Promise<...>` (boleh kirim sendiri lalu return kosong), `extra?` (params `sendMessage` tambahan untuk prompt), `on_text?(ctx, text, data)` — mutasi `data`; return string non-kosong = error validasi, string dikirim ke user dan step **tidak** maju (prompt tidak otomatis dikirim ulang).
- Konstruktor melempar `Error` jika `name` kosong / `steps` kosong.
- `start(ctx)`: tulis state `{ step: 0, data: {} }` lalu kirim prompt step 0.
- `handle(ctx)`:
  - Hanya memproses `message` / `business_message`; tipe lain → `false`.
  - Tidak ada state aktif → `false`.
  - Command: jika termasuk cancel → hapus state, panggil `on_cancel` atau kirim `cancel_text`, return `true`. Command lain → return `false` (diteruskan ke layer berikutnya, state tetap).
  - Teks undefined (foto/sticker/dll.) → kirim `non_text_text` (jika non-kosong), return `true`, step tidak maju.
  - Step dijalankan; setelah step terakhir sukses → **clear state dulu**, baru `on_done(ctx, data)`.
- `middleware()` → `async (ctx, next) => { if (await this.handle(ctx)) return; await next(); }`. Daftarkan dengan `bot.use(conv.middleware())` **sebelum** command pemicu.
- `is_active(ctx)` → cek state ada dan `typeof step === 'number'`.

### 5.7 `session.ts`

- `SessionStore<T>` membungkus satu key di `kv`/`cache`: `key`, `get()` (pakai default factory tapi tidak menulis), `peek()` (raw/null), `has()`, `set(value)` (sertakan ttl bila ada), `update(fn)` (baca → `fn(draft)` boleh mutasi atau return replacement → tulis → return hasil), `patch(partial)` (`Object.assign` ke draft), `clear()` (delete, return boolean apakah ada).
- `session_store(subject, options)`:
  - `scope`: `'chat_user'` (default) → ids `[chat_id, user_id]`; `'chat'` → `[chat_id ?? user_id]`; `'user'` → `[user_id ?? chat_id]`. Id yang tidak ada jadi `'x'`.
  - `storage`: `'kv'` (default) atau `'cache'`.
  - Key = `storage_key('sess', name ?? 'default', ...ids)` → bentuk `sess:<name>:<chat>:<user>` (aman terhadap karakter terlarang & panjang).
  - `ttl` diteruskan ke setiap `set`.

### 5.8 `ratelimit.ts`

`rate_limit(options)` → `Middleware` fixed-window di atas `incr` atomik.

- Opsi: `limit` (int ≥ 1), `window` (int detik 1..2.592.000), `prefix` (default `'default'`), `storage` (`'cache'` default / `'kv'`), `scope` (`'user'` default / `'chat'` / `'global'`), `key?: (ctx) => string | number | undefined` (override scope), `on_limited?: string | Handler`.
- Validasi gagal → `RangeError`.
- Key = `storage_key('rl', prefix, part)`. `part` = `options.key(ctx)` atau user id / chat id / `'global'`; fallback `'user'` / `'chat'`.
- `count = await runtime[storage].incr(key, 1, { ttl: window }) ?? 1`; jika `count > limit`: kirim `on_limited` (string → `ctx.reply` bila ada chat; function → dipanggil `(ctx, next)`) lalu **return tanpa `next()`**; selain itu `await next()`.
- Tidak ada timer/sleep di dalam limiter.

### 5.9 `keyboard.ts`

- `utf8_length(text)` — hitung byte UTF-8 tanpa `TextEncoder` (aman untuk surrogate pair).
- `assert_callback_data(data)` — guard 64 byte UTF-8, lempar `TgError('CALLBACK_DATA_TOO_LONG')`.
- `callback_data(namespace, ...parts)` — bagian di-`encodeURIComponent`, digabung `:`; namespace kosong → `TgError('CALLBACK_DATA')`; hasil > 64 byte → throw.
- `parse_callback_data(data)` — kebalikan; decode per bagian dengan fallback raw.
- Builder: `inline_button(text, data, options?)` (validasi 64 byte), `url_button`, `web_app_button`, `switch_inline_button`, `switch_inline_current_button`, `copy_button`, `inline_keyboard(rows)`, `reply_button`, `reply_keyboard(rows, options?)` (string jadi tombol teks), `remove_keyboard(selective?)`, `force_reply(placeholder?, selective?)` (field opsional dihilangkan bila undefined).

### 5.10 `format.ts`

- `escape_html` (`& < > " '`), `escape_markdown_v2` (semua reserved char MarkdownV2), `escape_markdown_v2_url` (`)` dan `\`).
- `raw(value)` → `RawHtml` bertanda Symbol internal; `html\`...\`` template tag: interpolasi di-escape HTML; `null`, `undefined`, `false` → `''`; array → dirender item-by-item lalu digabung; `raw()` tidak di-escape. **Catatan:** hasil nested `html\`...\`` adalah string biasa sehingga ikut di-escape — bungkus dengan `raw()` bila ingin nested HTML aman.
- Helper: `bold`, `italic`, `underline`, `strikethrough`, `spoiler` (`<tg-spoiler>`), `code`, `pre(text, language?)`, `link(text, url)`, `mention(user, text?)` (`tg://user?id=`).
- `split_text(text, limit=4096)` — chunk ≤ `limit` UTF-16 unit; prioritas pemotongan `\n\n`, `\n`, spasi pada posisi ≥ setengah limit; tidak memotong di tengah surrogate pair; membuang spasi/newline di awal sisa; `limit` invalid → `RangeError`; string kosong → `[]`.
- `truncate(text, max, ellipsis='…')` — potong aman terhadap surrogate pair.

### 5.11 `command.ts`

- Regex: `/^\/([A-Za-z0-9_]{1,32})(?:@([A-Za-z0-9_]{1,64}))?(?:\s+([\s\S]*))?$/`.
- `parse_command(text)` → `{ name (lowercase), args, raw, mention? (lowercase) }` atau `undefined`. Harus mulai `/` di karakter pertama.
- `split_args(args)` — split whitespace dengan dukungan kutip sederhana `"..."` / `'...'` (tidak nested).

### 5.12 `filters.ts`

`Filter = (ctx) => boolean` (kecuali `is_chat_admin` async).

- `chat_type(...types)`, `is_private`, `is_group`, `is_channel`, `from_user(...ids)`, `chat_id_is(...ids)`.
- `has_text`, `has_caption`, `is_reply`, `is_forwarded` (cek `forward_origin`), `is_bot_command`, `has_photo`, `has_document`, `has_video`, `has_voice`, `has_audio`, `has_animation`, `has_sticker`, `has_location`, `has_contact`, `has_poll`, `has_dice`.
- `text_matches(pattern)` — string substring; RegExp `exec` (match disimpan ke `ctx.state.hears_match`; tidak me-reset `lastIndex`).
- `command_is(...names)` — normalisasi lowercase tanpa `/`.
- `is_chat_admin(chat_id?)` — async, panggil `ctx.api.getChatMember({ chat_id: chat_id ?? ctx.chat_id, user_id })`, status `creator`/`administrator` → true; error → false.

### 5.13 `errors.ts`

- `is_bot_api_error(err)` — duck-typing: object dengan `code: number` dan `description: string` (cocok untuk `BotApiError` SDK maupun error plain di test).
- `get_retry_after(err)` → `parameters.retry_after` number / null; `is_flood_wait(err)` → code 429 + retry_after; `is_blocked_by_user(err)` → code 403 + deskripsi blocked/deactivated/not found; `get_migrate_to_chat_id(err)` → `parameters.migrate_to_chat_id`.
- `error_message(err)` → `.message` / string / JSON / fallback (aman untuk circular).
- `safe_call(fn)` → `{ ok: true, value } | { ok: false, error }`.
- `with_retries(fn, { attempts=3, retry_on? })` — **tanpa sleep**; default retry hanya `BotApiError` code ≥ 500; 429 tidak di-retry (tidak ada timer; pakai tasks).

### 5.14 `keys.ts`

- Key valid: `/^[A-Za-z0-9_\-.:/]{1,128}$/`.
- `fnv1a_hex(input)` — FNV-1a 32-bit, 8 hex char.
- `safe_key_part(value)` — karakter di luar `[A-Za-z0-9_-]` jadi `_`; kosong → `_`; jika berubah atau > 48 char → `<39 char pertama>_<fnv1a_hex(original)>`.
- `storage_key(prefix, ...parts)` — buang part null/undefined/`''`; tiap part lewat `safe_key_part`; gabung `:`; jika > 128 → `<119 char pertama>_<fnv1a_hex(key)>`.

### 5.15 `entry.ts`

- `define_handler(fn)` — identity, hanya typing `(payload, ctx: TgHandlerContext)`.
- `define_task<TInput>(fn)` — wrapper async `(input, ctx: TaskTriggerContext)`.
- `define_endpoint<TInput, TOutput>(fn)` — wrapper async `(input, ctx: EndpointContext)`.
- `task_meta(ctx)` — `ctx.task`.
- `reschedule(runtime, ctx, input, options?)` — enqueue ulang `ctx.task.name` dengan input & opsi; `TgError('NO_TASK')` bila `ctx.task.name` tidak ada; `TgError('NO_TASKS')` bila `runtime.tasks` tidak ada.

### 5.16 `telegram/*.generated.ts` & generator

**Jangan edit manual.** Regenerate: ganti `scripts/api.json` → `npm run gen`.

- `types.generated.ts`: untuk tiap tipe spec: interface (fields, `?` untuk optional, union types, doc comment) atau union alias untuk subtypes; `InputFile` di-skip (berasal dari `'sdk'`).
- `methods.generated.ts`:
  - `import type { InputFile } from 'sdk'; export type { InputFile };` → **satu-satunya generated file yang menyentuh `'sdk'` (type-only)**.
  - `import type * as Tg from './types.generated.ts';`
  - Untuk tiap method: `export interface <Method>Params { ... }` (field optional sesuai spec; semua tipe Telegram di-qualify `Tg.X`).
  - `export interface BotApi { method(params?: Params): Promise<Result>; ... }`; argumen `params` opsional jika tidak ada field required.
  - `export type BotApiMethodName = keyof BotApi;` `BotApiParamsOf<M> = Parameters<BotApi[M]>[0]`; `BotApiResultOf<M> = Awaited<ReturnType<BotApi[M]>>`.
- Generator (`scripts/generate-types.mjs`):
  - `doc()` meratakan whitespace, escape `*/`, potong > 320 char.
  - `ts_type`/`union` handle `Array of X`, primitive mapping (`Integer`/`Float` → number, `String`, `Boolean`, `True` → `true`), `InputFile`.
  - Subtypes di-map lewat `ts_type(s)` (bukan join mentah — pernah bug `Array of X` menghasilkan teks invalid).
  - Error jika referensi tipe tak dikenal di method, nama params duplikat, atau params collide dengan nama tipe.
  - Output header menyebut versi + tanggal release spec.
- Quirk spec yang sudah diketahui: beberapa field wajib di Bot API bisa tercatat optional (mis. `sendMessage.chat_id`/`text`); helper `ctx.reply*` selalu mengisi `chat_id` + `text`. Method tanpa parameter punya signature `method(params?: XParams)`; `getMe(params?)`.
- Setelah regenerate: cek `Update` punya tipe baru → pastikan set tipe pesan di `context.ts` (`MESSAGE_UPDATE_TYPES`) dan `bot.ts` (`MESSAGE_TYPES`, `MESSAGE_TYPES_EDITED`) masih sesuai; jalankan `npm run check`.

### 5.17 Contoh bot (`src/lib/bot.ts` + handlers/tasks/endpoints)

- `export const bot = create_bot()` (dari `./tgbot/tgcloud.ts`).
- Fitur: middleware `rate_limit` (20 per 60 detik, per user, prefix `demo`, `on_limited` teks); `Conversation<Feedback>` (`/feedback`, 2 step, ttl 900, scope `chat_user`, cancel `cancel`/`batal`); command `/start`, `/help`, `/ping`, `/id`, `/count`, `/feedback`, `/cancel`, `/remind`, `/keyboard`, `/removekeyboard`; `hears('Menu')`, `hears('Info')`; callback `menu` (bagian `help`/`counter`/default) dan `counter` (`inc`/`reset`, disimpan di session `counter`); `on('inline_query')` echo article; `otherwise` (callback → jawab kedaluwarsa; teks → echo); `catch` (log + balas maaf).
- `/remind <detik> <pesan>`: validasi integer 1..86400, `runtime.tasks.enqueue('remind', { chat_id, text }, { delay: seconds })`.
- `src/tasks/remind.ts`: `create_tgcloud_runtime()` + `define_task<RemindInput>`, kirim `Pengingat: <text>`.
- `src/endpoints/me.ts`: `define_endpoint<MeInput>`, kembalikan `{ user_id, first_name, echo, auth_date }` dari `ctx.initData`.
- `src/schema.ts`: `export {}` (placeholder; contoh schema ada di komentar).
- Handler files hanya satu baris inti: `export default bot.handler('<type>')`.

---

## 6. Build, package, dan CLI

### 6.1 Scripts (`package.json`)

| Script | Isi | Efek |
|---|---|---|
| `gen` | `node scripts/generate-types.mjs` | regenerate `src/lib/tgbot/telegram/*.generated.ts` |
| `build` | `tsc -p tsconfig.json` | compile seluruh `src/` → `tgcloud/` (contoh + library) |
| `build:lib` | `tsc -p tsconfig.build.json && node scripts/postbuild-lib.mjs` | compile `src/lib/tgbot` → `dist/` + deklarasi + post-process |
| `typecheck` | `tsc -p tsconfig.json --noEmit` | cek tipe source & contoh |
| `pretest` | `npm run build && npm run build:lib` | otomatis jalan sebelum `npm test` |
| `test` | `node --import ./test/setup.ts --test test/*.test.ts` | jalankan semua test |
| `check` | `npm run typecheck && npm test` | gerbang utama |
| `prepare` | `npm run build:lib` | build `dist/` saat install/pack dari git |
| `pack:check` | `npm pack --dry-run` | lihat isi tarball npm |
| `deploy` | `npm run build && tgcloud push` | build contoh lalu push ke cloud |
| `status`, `run` | `tgcloud status`, `tgcloud run` | CLI cloud (butuh login) |

### 6.2 `tsconfig.json` (build utama)

- `target ES2022`, `module NodeNext`, `moduleResolution NodeNext`, `lib ["ES2022"]`, `types ["node"]`, `rootDir src`, `outDir tgcloud`, `strict`, `skipLibCheck`, `noEmitOnError`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, `declaration: false`, `sourceMap: false`.
- `allowImportingTsExtensions: true` + `rewriteRelativeImportExtensions: true`: source selalu import relatif dengan ekstensi `.ts`; emit menulis `.js`.
- `verbatimModuleSyntax: true`: wajib `import type` / `export type` untuk tipe.
- `erasableSyntaxOnly: true`: tidak boleh `enum`, `namespace`, parameter properties (`constructor(private x)`), dll. — kode harus bisa di-strip Node 26 native TS.
- `include`: `src/**/*.ts`, `src/**/*.d.ts` (test tidak ikut typecheck tsc; test dijalankan Node langsung).

### 6.3 `tsconfig.build.json` + `scripts/postbuild-lib.mjs` (package npm)

- Extends `tsconfig.json`; override `rootDir: src/lib/tgbot`, `outDir: dist`, `declaration: true`; `include` hanya `src/lib/tgbot/**`.
- `tsc` tidak menyalin `.d.ts` input (`sdk.d.ts`) ke `dist/`. `postbuild-lib.mjs`:
  1. Copy `src/lib/tgbot/sdk.d.ts` → `dist/sdk.d.ts`, rewrite specifier `.ts` → `.js` (`./telegram/methods.generated.ts`, `./runtime.ts`).
  2. Walk semua `dist/**/*.d.ts`, rewrite specifier relatif ber-ekstensi `.ts` → `.js` dengan regex `(['"])(\.[^'"]+)\.ts\1` → `$1$2.js$1`.
  3. Tambahkan `/// <reference path="./sdk.d.ts" />` di baris pertama `dist/index.d.ts` bila belum ada.
- Konsekuensi: semua import relatif di source **wajib** berekstensi `.ts`; import relatif tanpa ekstensi tidak akan dibetulkan postbuild dan bisa merusak deklarasi.
- `dist/` di-commit. Jika mengubah library, `npm run check` (atau `build:lib`) membangun ulang `dist/`, lalu commit perubahan `dist/` bersama `src/`.

### 6.4 `package.json` — bentuk package

- `name: tgcloud-bot`, `type: module`, `main: ./dist/index.js`, `types: ./dist/index.d.ts`, `bin: { "tgcloud-bot": "./bin/tgcloud-bot.mjs" }`.
- `exports`:
  - `"."` → `types: ./dist/index.d.ts`, `import/default: ./dist/index.js` (pure, tanpa `sdk`).
  - `"./tgcloud"` → `types: ./dist/tgcloud.d.ts`, `import/default: ./dist/tgcloud.js` (butuh `sdk`).
  - `"./package.json"`.
  - Deep import ke file internal diblokir exports map — tambahkan entry baru di `exports` bila memang perlu subpath publik.
- `files`: `["dist", "src/lib/tgbot", "bin", "README.md"]` — tarball hanya berisi itu (contoh bot, test, scripts, tsconfig tidak ikut). `npm pack --dry-run` saat ini ~62 file / ~213 kB.
- Runtime dependencies: **tidak ada**. DevDependencies: `@tgcloud/cli`, `@types/node`, `typescript`.
- `prepare` menjalankan `build:lib`; namun npm 11 di environment ini memunculkan peringatan `allowScripts` yang bisa memblokir install-script. Karena itu `dist/` **wajib** tetap di-commit agar `npm install github:SenpaiSeeker/tgcloud` tetap berfungsi.

### 6.5 CLI `bin/tgcloud-bot.mjs`

- Node ESM murni (tidak lewat TS). Root package dihitung dari `import.meta.url` (`..` dari `bin/`). Versi dibaca dari `package.json`.
- Perintah:
  - `tgcloud-bot sync [target] [--js-only | --ts-only]` — default target `process.cwd()`. Validasi target harus direktori yang ada. Flag tak dikenal / argumen berlebih / `--js-only` + `--ts-only` → pesan error + exit 1. Tanpa argumen / `-h` / `--help` → usage. `-v` / `--version` → versi.
  - Copy JS: `dist/**/*.js` → `<target>/tgcloud/lib/tgbot/**` (hanya `.js`).
  - Copy TS: `src/lib/tgbot/**/*.ts` (termasuk `.d.ts`) → `<target>/src/lib/tgbot/**`.
  - Copy idempotent: menimpa file library yang sama, tidak menghapus file lain di target, tidak ada manifest/state.
  - Output menyebut jumlah file dan contoh import:
    - TS: `import { create_bot } from './tgbot/tgcloud.ts'` + helper dari `'./tgbot/index.ts'`.
    - JS: `import { create_bot } from './tgbot/tgcloud.js'` + helper dari `'./tgbot/index.js'`.
- Jika `dist/` tidak ada (package belum dibuild) → exit 1 dengan pesan `missing library files`.
- Perubahan CLI: update `usage()`, pesan output, README, dan `test/package.test.ts`.

### 6.6 Syarat project konsumen

Mode TS (`src/` → `tgcloud/`):
- `package.json`: `"type": "module"`, devDependency `typescript`, `@types/node` (untuk tipe `console`).
- `tsconfig.json`: `module: NodeNext`, `moduleResolution: NodeNext`, `target/lib ES2022`, `types: ["node"]`, `rootDir: src`, `outDir: tgcloud`, `strict`, `allowImportingTsExtensions: true`, `rewriteRelativeImportExtensions: true`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true`, `noEmitOnError: true`, `skipLibCheck: true`, `include: ["src/**/*.ts", "src/**/*.d.ts"]`.
- Import library relatif: `create_bot` dari `'./tgbot/tgcloud.ts'`, helper/types dari `'./tgbot/index.ts'` (atau `'../lib/tgbot/...'` dari `src/handlers/`).
- Emit `tsc` menulis seluruh library ke `tgcloud/lib/tgbot/*.js` dengan import `.js`.

Mode JS langsung:
- `npx tgcloud-bot sync --js-only`; import dari `tgcloud/lib/...`: `'./tgbot/tgcloud.js'` + `'./tgbot/index.js'`. Tidak perlu toolchain TS.

Catatan: `import 'tgcloud-bot'` di dalam modul yang di-deploy ke tgcloud **tidak akan resolve** — wajib relatif hasil `sync`.

### 6.7 Deploy bot contoh

- Butuh login: `npx tgcloud login` (token BotFather menu Serverless). Jangan pernah menulis token ke repo/AGENTS/commit. Remote git lokal bisa berisi credential di `.git/config` — jangan print `git remote -v` mentah-mentah.
- `npm run deploy` = build (`tgcloud/`) + `tgcloud push`. `tgcloud push` sendiri tidak build.
- Schedule dicontohkan di komentar `tgcloud.jsonc` (`schedules: { "<name>": { task, cron } }`).
- Test cepat cloud: `npm run run -- handlers/message '<json payload>'`.

---

## 7. Konvensi kode & invariant

1. **TypeScript ketat, erasable-only.** Tidak ada `enum`, `namespace`, parameter properties; pakai union literal / `const` object. `import type` wajib untuk import yang hanya tipe (`verbatimModuleSyntax`).
2. **Ekstensi import.** Di dalam `src/`, semua import relatif pakai `.ts` (mis. `'./types.ts'`, `'../lib/tgbot/index.ts'`). Jangan menulis `.js` di source TS. Jangan menulis import relatif tanpa ekstensi. Postbuild/tsc yang mengubah ke `.js` saat emit.
3. **Gaya nama.** Fungsi & variabel `snake_case`; tipe/interface/class/enum-like `PascalCase`; file library `snake_case.ts`. Konstanta boleh `UPPER_SNAKE_CASE` untuk tabel internal (`MESSAGE_TYPES`, dll.).
4. **Komentar.** Hanya untuk hal non-obvious (alasan platform, edge case, format key). JSDoc singkat pada API publik/opsi. Tanpa komentar basa-basi, tanpa TODO/stub.
5. **Tanpa dependency runtime.** Library tidak boleh import package npm apa pun; hanya modul relatif + (di `tgcloud_runtime.ts` saja) `'sdk'`. Jangan pakai Node builtin (`node:*`), `Buffer`, `process`, timer, `crypto`, dll. di modul yang di-deploy. Gunakan `runtime.now()`, `runtime.fetch`, `runtime.tasks`, `runtime.kv/cache`, dan JS standar (mis. loop untuk UTF-8 length, `Uint8Array` untuk bytes).
6. **Pemisahan pure vs sdk.** `index.ts` dan semua modul inti tidak boleh menarik `sdk` (langsung atau tidak langsung). Yang boleh: `tgcloud_runtime.ts` (import nilai dari `'sdk'`), `tgcloud.ts` (re-export), `sdk.d.ts` (deklarasi ambient), dan type-only import `InputFile` di `methods.generated.ts`/`context.ts`. `test/package.test.ts` mengecek `dist/index.js` bebas `from 'sdk'`.
7. **Runtime injection.** Modul inti hanya mengakses platform lewat `ctx.runtime` / argumen `runtime`. Jangan menambah akses global `sdk` di `Context`/`Bot`/`Session` dst. — itu merusak test tanpa hook.
8. **Error.** Error pemakaian library → `throw new TgError(code, message)` dengan `code` stabil `UPPER_SNAKE` (`NO_CHAT`, `NO_EDIT_TARGET`, `NO_TASK`, `NO_TASKS`, `CALLBACK_DATA`, `CALLBACK_DATA_TOO_LONG`). Validasi argumen angka → `RangeError`. Error platform diteruskan apa adanya (biar pemanggil bisa cek `is_bot_api_error`). Empat helper `Message`/update jangan melempar untuk kondisi normal (mis. `answer` non-callback → `false`, `delete_message` tanpa message → `false`).
9. **Bot chain.** Handler terminal kecuali memanggil `next()`. Jangan mengubah perilaku `next()` memoization tanpa test. `otherwise` selalu di ujung. `dispatch` menelan error setelah `report_error` dan return `true`.
10. **Konstanta tipe pesan.** Tiga set di dua file:
    - `context.ts`: `MESSAGE_UPDATE_TYPES` = `message`, `edited_message`, `channel_post`, `edited_channel_post`, `business_message`, `edited_business_message`, `guest_message`.
    - `bot.ts`: `MESSAGE_TYPES` = `message`, `business_message`; `MESSAGE_TYPES_EDITED` = `message`, `edited_message`, `business_message`, `edited_business_message`.
    Jika Bot API menambah tipe pesan baru, perbarui keduanya secara sadar (jangan asal tambah ke `hears`/`command` tanpa memikirkan edit).
11. **Session & key.** Semua key kv/cache harus lolos `is_valid_storage_key` dan ≤ 128 char — gunakan `storage_key()`; jangan menyusun key mentah dari input user. Hormati batas TTL 2.592.000 detik dan value ≤ 64 KB.
12. **Callback data.** Selalu lewat `callback_data()` / `inline_button()` supaya guard 64 byte UTF-8 dan encoding konsisten. `parse_callback_data` / `callback_parts` men-decode per bagian.
13. **Formatting.** Jangan menyisipkan input user ke HTML tanpa `escape_html`/`html` tag/`raw` yang disengaja. `html` tag meng-escape semua interpolasi non-`raw`.
14. **Generated files.** Jangan edit `telegram/*.generated.ts`; ubah `scripts/generate-types.mjs` + `scripts/api.json`, lalu `npm run gen`. Jangan edit `dist/`; bangun ulang via `npm run build:lib`.
15. **Dokumentasi.** Perubahan perilaku publik / packaging / cara install harus memperbarui `README.md`; perubahan arsitektur/aturan harus memperbarui `AGENTS.md`.

---

## 8. Test suite

### 8.1 Cara kerja

- Runner: `node --import ./test/setup.ts --test test/*.test.ts` (Node 26; TS di-strip native, tanpa ts-node/tsx).
- `test/setup.ts` memakai `module.registerHooks` untuk memetakan specifier `'sdk'`, `'sdk/api'`, `'sdk/fetch'`, `'sdk/tasks'` ke `test/mock_sdk.ts`. Jika kode baru mengimport subpath SDK lain (mis. `'sdk/db'`), tambahkan mapping di sini dan ekspor yang dibutuhkan di `test/mock_sdk.ts`.
- `pretest` menjalankan `build` + `build:lib`, jadi `test/compiled.test.ts` dan `test/package.test.ts` selalu menguji output terbaru.
- Test TIDAK di-typecheck oleh tsc (di luar `include`), tapi tetap harus TS erasable yang valid untuk Node 26 (gunakan `import type`, tanpa enum/namespace).
- Jangan jalankan `node --test test/*.test.ts` tanpa `--import ./test/setup.ts` — test yang menyentuh `sdk`/compiled output akan gagal resolve `'sdk'`. Gunakan `npm test` atau `npm run check`.

### 8.2 Mock & helper

- `test/mock_sdk.ts`:
  - `api` = Proxy async: mencatat setiap panggilan ke `__calls` (`{ method, params }`), lalu memakai `__stub(method, handler)` bila ada; default response per method (`sendMessage` → Message, `sendMediaGroup` → array, `answerCallbackQuery`/`deleteMessage`/`sendChatAction`/`setMessageReaction`/`answerInlineQuery` → `true`, `getChatMember` → `{ status: 'member' }`, dll.).
  - `MemoryStore` untuk `kv`/`cache`: `map`, `set_log`, `incr_log`; method kv standar; `incr` menghormati `options.create === false` (null bila key tidak ada).
  - `tasks.enqueue` mencatat ke `__tasks`; `fetch` stub yang melempar; `db = {}`.
  - Kelas `InputFile`, `BotApiError`, `EndpointError`, `TaskError`, `CacheError`, `KvError`; `__reset_mock()` mengosongkan calls/tasks/stubs + `kv`/`cache`.
- `test/helpers.ts`: `user`, `chat`, `message`, `callback_query`, `inline_query`, `update` factories; `make_runtime(stubs?)` → `{ runtime, calls, kv, cache, tasks }` — runtime dengan `api` mock singleton, `kv`/`cache` **instance baru** (bukan singleton mock), `tasks` per-harness, `now: () => 1767000000`; `calls_of(calls, method)` filter.
- Test `misc.test.ts` (`create_bot`) dan `compiled.test.ts` memakai runtime live dari `create_tgcloud_runtime()` sehingga menyentuh singleton `kv`/`cache`/`__calls` di mock; panggil `__reset_mock()` di awal test.

### 8.3 Cakupan saat ini (67 test)

| File | Fokus |
|---|---|
| `format.test.ts` | escape HTML/MarkdownV2, html tag (`raw`, array, null/undefined/false), helper format, `split_text` (limit, paragraf, surrogate), `truncate` |
| `command.test.ts` | `parse_command` (mention, argumen, malformed), `split_args` kutip |
| `keyboard.test.ts` | `callback_data`/`parse_callback_data` roundtrip + guard 64 byte, `utf8_length`, semua builder |
| `keys-session.test.ts` | FNV hash, sanitasi key, `SessionStore` CRUD/ttl, `session_store` scope |
| `context.test.ts` | getter Context, semua reply helper + parameter, `reply_rich`, `reply_long`, `NO_CHAT`, callback answer/edit/markup/delete/react, inline edit target, session isolasi |
| `conversation.test.ts` | langkah + validasi + selesai, cancel, pass-through command, non-text, per-user + ttl, `is_active`/`start`, `cancel_text` |
| `ratelimit.test.ts` | limit + `on_limited`, per user, scope chat/global/custom key, kv vs cache, validasi |
| `bot.test.ts` | urutan middleware + `next`, short-circuit, command/mention, `hears`, callback prefix/RegExp/predicate, `on` array/tipe, `filter`, `handler(type)` + `ctx.update`, error → `catch`, return false |
| `misc.test.ts` | errors, filters (`text_matches`, `is_chat_admin`), entry (`define_*`, `reschedule`, error kode), `create_bot` |
| `compiled.test.ts` | E2E `tgcloud/handlers/{message,callback_query,inline_query}.js`, `tasks/remind.js`, `endpoints/me.js`: `/start`, `/help`, `/id`, hears, fallback, callback menu/counter, conversation feedback + kv, inline query, `/remind` + task, endpoint |
| `package.test.ts` | bentuk package.json, deklarasi `.d.ts` (tanpa specifier `.ts`, reference `sdk.d.ts`), entry pure vs tgcloud, CLI sync/flag/error/help/version |

### 8.4 Menambah test

- File baru `test/<area>.test.ts` otomatis ikut pola `test/*.test.ts`.
- Import source langsung dengan `.ts` (`../src/lib/tgbot/xxx.ts`) atau output compiled (`../tgcloud/...js`) untuk test E2E.
- Gunakan `node:test` (`test`, `test.todo` bila perlu) + `node:assert/strict`.
- Untuk test yang butuh `sdk`, pastikan setup hook terpasang (jalankan lewat `npm test`), atau `make_runtime` untuk runtime palsu.
- Update angka test di `README.md` dan dokumen ini bila perlu; `package.test.ts` mencocokkan output CLI `tgcloud-bot 1.0.0` — jika versi `package.json` di-bump, update regex di test tersebut.

---

## 9. Recipe / tugas umum

### 9.1 Menambah fitur library baru

1. Buat/ubah file di `src/lib/tgbot/` (pure; import relatif `.ts`).
2. Ekspor dari `src/lib/tgbot/index.ts` (pure). Jika butuh `sdk`, taruh di `tgcloud_runtime.ts`/`tgcloud.ts` dan ekspor dari `tgcloud.ts` saja.
3. Tambah test di `test/` (unit + bila perlu E2E `compiled.test.ts`).
4. `npm run check` → membangun `tgcloud/` + `dist/` dan menjalankan test.
5. Cek `dist/` berubah sesuai (file `.js` + `.d.ts` baru; deklarasi memakai `.js`).
6. Update `README.md` (API table/contoh) dan `AGENTS.md` bila arsitektur berubah. Commit `src/`, `test/`, `dist/`, docs.

### 9.2 Regenerate tipe Bot API

1. Ganti `scripts/api.json` dengan spec terbaru (format PaulSonOfLars).
2. `npm run gen`.
3. Periksa diff `src/lib/tgbot/telegram/types.generated.ts` dan `methods.generated.ts`; cek tipe/update baru.
4. Sesuaikan set tipe pesan di `context.ts` / `bot.ts` bila perlu; cek test/compiled masih cocok.
5. `npm run check`; commit source + `dist/` hasil build ulang.

### 9.3 Menambah handler / task / endpoint contoh

- Handler baru: `src/handlers/<update_type>.ts` → `export default bot.handler('<update_type>')` (satu level, nama = tipe update).
- Logic bot tambahan di `src/lib/bot.ts` (atau modul lib terpisah di `src/lib/`).
- Task baru: `src/tasks/<name>.ts` → `export default define_task<Input>(async (input, ctx) => { ... })`; gunakan `create_tgcloud_runtime()` dari `../lib/tgbot/tgcloud.ts` untuk api/kv/tasks; enqueue `runtime.tasks.enqueue('<name>', input, { delay })`, maksimal 24 jam; untuk lanjut `reschedule`.
- Endpoint baru: `src/endpoints/<name>.ts` → `export default define_endpoint<Input, Output>((input, ctx) => ...)`; `ctx.initData` sudah terverifikasi.
- Tambah test E2E di `compiled.test.ts` bila alur penting; `npm run check`.

### 9.4 Mengubah CLI / packaging

- Semua logika CLI di `bin/tgcloud-bot.mjs` (plain ESM Node, tidak di-compile). Jaga `#!/usr/bin/env node` dan mode executable.
- Update `usage()`, output contoh import di `command_sync`, README, dan `test/package.test.ts` (test menjalankan CLI via `execFileSync` ke direktori temp).
- Jika menambah file library baru: pastikan otomatis masuk `dist/` (build:lib) dan tersalin oleh sync (filter ekstensi). Jika menambah file non-library yang harus ikut package, ubah `files` di `package.json`.
- Jika menambah subpath export di `package.json`, tambahkan test di `package.test.ts`. Jika menambah file yang di-reference deklarasi, pastikan postbuild menyalin/rewrite-nya.
- Verifikasi tarball: `npm run pack:check`; idealnya uji install tarball di folder kosong + `npx tgcloud-bot sync` + compile TS contoh.

### 9.5 Mengubah perilaku bot contoh

- Edit `src/lib/bot.ts` / handler / task / endpoint; jalankan `npm run check`; test compiled akan menangkap regresi alur utama.
- Perbarui test `compiled.test.ts` bila teks/alur berubah (test mencocokkan string output contoh seperti `'Halo, Ann!'`, `'Daftar perintah'`, `'Counter: 1'`, `'Pengingat: minum'`, dll.).

---

## 10. Pitfalls & catatan halus

- **Jangan** menambahkan `export * from './tgcloud_runtime.ts'` atau `'./tgcloud.ts'` ke `index.ts`; itu membuat import root butuh `sdk` dan merusak mode Node biasa (test `package.test.ts` akan gagal).
- **Jangan** memakai `import ... from '../../tgcloud/...'` di source library. `tgcloud/` hanya output contoh.
- **Jangan** edit `dist/` atau generated files manual; selalu build/gen ulang. `dist/` di-commit supaya install dari GitHub tidak bergantung pada `prepare` yang bisa diblokir npm 11.
- **Jangan** menambah relative import tanpa `.ts` di `src/`: `rewriteRelativeImportExtensions` + postbuild hanya mengubah yang berekstensi `.ts`; deklarasi `.d.ts` bisa menunjuk path invalid.
- **Jangan** menambah Node builtin (`node:fs`, `node:path`, `Buffer`, `setTimeout`, `process`, `crypto`) ke `src/lib/tgbot` — runtime tgcloud tidak menyediakannya. Test boleh memakai Node API; library tidak.
- **Jangan** pakai `TextEncoder` di library; sudah ada `utf8_length` tanpa asumsi platform.
- **Jangan** mengandalkan `Date.now()` di library inti; gunakan `runtime.now()` (contoh bot boleh `Date.now` untuk ukur ping karena berjalan di isolate yang sama).
- **`api` mengembalikan hasil langsung** — jangan cek `res.ok`; error dilempar sebagai `BotApiError`. SDK `fetch` mengembalikan `Response`-like dengan `ok`, `status`, `json()`.
- **Typing Bot API**: `UpdatePayloads` hanya berisi key non-`update_id` yang ada di `Update`; `UpdateType` include semua tipe update Bot API 10.5. `ctx.type` bisa salah satu dari itu; getter Context dirancang defensif untuk payload apa pun.
- **`Context.message` vs `payload`**: untuk `callback_query`, `ctx.message` adalah `cb.message` hanya jika accessible (`date !== 0`); `ctx.chat` tetap bisa dari `cb.message.chat`; `ctx.chat_id` undefined untuk inline callback. Edit memakai `inline_message_id` bila ada.
- **`Context.reply_*`** menimpa `chat_id`/`text` setelah spread `extra`, jadi `extra` tidak bisa membajak target; `edit*` menaruh target setelah spread `extra`.
- **`Conversation.on_text` return string** = pesan error dikirim, step diam (tidak mengirim ulang prompt). Return `undefined`/`void` = lanjut. `on_done` dipanggil setelah state di-clear; `on_cancel` juga setelah clear.
- **`Conversation.middleware`** harus didaftarkan sebelum command pemicu; command selain cancel di-pass melalui `next()` (state tetap). Hanya tipe `message`/`business_message` yang diproses.
- **`Bot.command` & `hears`** tidak menangani `edited_message` secara default (kecuali `command(..., { include_edited: true })`); `hears` selalu tanpa edited. `business_message` termasuk.
- **`Bot.callback` prefix** `foo` TIDAK cocok dengan `foobar`; harus `foo` persis atau `foo:...`. `foo:` cocok `foo:...` saja. `callback_rest` mentah; `callback_parts` decode.
- **Callback data 64 byte** dihitung UTF-8 (emoji 4 byte; setelah `encodeURIComponent` lebih besar lagi). `callback_data()` melempar di construction time, bukan saat kirim.
- **`Bot` error handling**: error dari `match`/handler ditangkap di `dispatch`, diteruskan ke `catch`/`on_error`, hasil dispatch tetap `true`. Jangan lempar dari error handler (hanya di-log).
- **`otherwise`**: ditempel setelah semua layer; middleware `use` yang memanggil `next()` akan tetap membungkus fallback; jika handler sebelumnya terminal, fallback tidak jalan.
- **`rate_limit`** memakai `runtime[storage]`; `on_limited` function menerima `(ctx, next)` — jika memanggil `next()` chain lanjut; string hanya dikirim jika `ctx.chat_id !== undefined`.
- **`SessionStore.update`** menulis ulang meski `fn` tidak mengubah apa pun; `get()` dengan default factory tidak menulis key; `clear()` mengembalikan apakah key ada.
- **Session key collision**: `scope: 'chat_user'` memakai `sess:<name>:<chat>:<user>`; `scope: 'chat'` hanya `[chat]`; `scope: 'user'` hanya `[user]`. Conversation memakai name `conv_<name>` sehingga key jadi `sess:conv_<name>:...`.
- **Key sanitisasi**: `safe_key_part` dapat meng-hash nilai yang tidak aman/panjang; jangan berharap key mentah bisa di-parse balik. Test telah mencakup ini.
- **TTL 2.592.000 detik** (30 hari) adalah batas platform; `rate_limit` memvalidasi `window` di rentang itu. `SessionStore` tidak memvalidasi ttl — biarkan platform menolak atau validasi di pemanggil.
- **Task**: `runtime.tasks` opsional di tipe; selalu cek sebelum enqueue di kode yang bisa jalan dengan runtime minim. `reschedule` melempar `TgError('NO_TASKS')`/`TgError('NO_TASK')`. Task tidak punya timer internal; gunakan `{ delay }` atau `{ at }` (maks 24 jam) dan ingat batas 10 enqueue per run.
- **`with_retries`** tidak menunggu (tidak ada sleep) dan tidak me-retry 429; untuk flood wait di tgcloud, jadwalkan ulang via task, bukan loop retry.
- **`format.html`**: nested `html` menghasilkan string yang akan di-escape lagi; gunakan `raw()` untuk hasil helper/HTML tepercaya. Array dirender tanpa pemisah, `null`/`undefined`/`false` hilang, `0` dan `''` dirender.
- **`split_text`** bekerja pada UTF-16 code unit; `limit` kecil (< 2) dengan emoji bisa memotong aman menjadi chunk kosong yang dilewati; test `split_text('😀'.repeat(5), 3)` memastikan well-formed. `reply_long` tidak memperhitungkan `parse_mode`/entity saat memotong.
- **`parse_command`** hanya menerima `/` di awal teks (tanpa spasi di depan), nama 1–32 `[A-Za-z0-9_]`, mention 1–64 `[A-Za-z0-9_]`; command dengan newline setelah nama membagi args pada whitespace pertama.
- **`text_matches` filter** tidak me-reset `RegExp.lastIndex` (berbeda dari `bot.hears`/`bot.callback` yang reset) — pakai regex tanpa flag `g`/`y` atau reset sendiri.
- **`package.test.ts`** meng-hardcode `tgcloud-bot 1.0.0` di output CLI. Bump versi di `package.json` → update assertion itu. `--version` mengambil dari `pkg.version` dinamis.
- **`test/compiled.test.ts`** bergantung pada `tgcloud/` hasil build; jangan jalankan sebelum `npm run build` (gunakan `npm test`/`npm run check`). Test package butuh `dist/` (`build:lib`).
- **`tgcloud/` gitignored, `dist/` tracked.** Jangan hapus `dist/` dari git atau menambahkannya ke `.gitignore`; jangan commit `tgcloud/`, `.tgcloud/`, `node_modules/`, `*.tgz`.
- **Credential**: jangan pernah mencetak/menulis token BotFather, isi `.tgcloud/`, atau URL remote yang memuat token ke output publik/commit/AGENTS. Jika perlu menyebut remote, pakai URL tanpa kredensial.
- **Contoh bot punya `bot.otherwise`** yang membalas semua teks; test compiled bergantung pada perilaku ini (mis. `'Kamu bilang: ...'`). Mengubah fallback berarti update test.
- **Contoh `feedback` conversation** menyimpan state di kv nyata (`conv_feedback`) pada runtime tgcloud; ttl 900 detik; setelah selesai menyimpan `feedback_last`. Test compiled memeriksa key `feedback_last` ada di singleton kv mock.
- **`schema.ts`** sengaja kosong (`export {}`); kalau menambah schema DB, ikuti komentar contoh dan ingat `tgcloud migrate` untuk apply; file harus tetap named export tabel.
- **`tgcloud.jsonc`** boleh JSON dengan komentar; schedule task harus punya file `tasks/<name>.js` yang sesuai.

---

## 11. Definition of done

Sebelum menyelesaikan tugas, pastikan:

- [ ] `npm run check` hijau (typecheck + build `tgcloud/` + build `dist/` + 67 test atau lebih).
- [ ] Perubahan library di `src/lib/tgbot/**` sudah tercermin di `dist/**` (commit keduanya) dan tidak ada import `sdk` baru di luar `tgcloud_runtime.ts`/`tgcloud.ts`.
- [ ] Semua import relatif source ber-ekstensi `.ts`; deklarasi `dist/*.d.ts` tidak mengandung specifier `.ts` (dicek `package.test.ts`).
- [ ] Jika menyentuh CLI/packaging: `test/package.test.ts` lolos; `npm run pack:check` wajar (tidak ada test/contoh yang tidak sengaja ikut); idealnya smoke-test install tarball di folder temp.
- [ ] Jika menyentuh contoh bot: `test/compiled.test.ts` lolos; `npm run build` menghasilkan `tgcloud/` yang valid (semua import relatif `.js`, hanya `'sdk'` yang bare).
- [ ] `README.md` (dan `AGENTS.md`) diperbarui bila perilaku publik, API, instalasi, atau arsitektur berubah.
- [ ] Tidak ada rahasia/token/path lokal yang ikut ter-commit; `git status` hanya berisi perubahan yang disengaja (termasuk `dist/` bila library berubah).
- [ ] Untuk perubahan yang perlu dilihat di GitHub: commit dan push ke remote (jangan pakai `--force` tanpa diminta).
