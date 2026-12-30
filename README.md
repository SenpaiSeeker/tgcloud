# tgcloud-bot

Library TypeScript lengkap untuk bot Telegram di **Telegram Serverless (tgcloud)**, plus satu bot contoh siap deploy.

Asumsi: runtime tgcloud hanya menjalankan file `.js` murni di dalam `tgcloud/` (tanpa `node_modules`, tanpa `Buffer`, tanpa timer, hanya `sdk` + modul relatif). Karena itu source TypeScript ada di `src/` dan di-compile `tsc` ke `tgcloud/`. **`tgcloud push` tidak melakukan build** — selalu pakai `npm run deploy` (build + push).

Repo ini sekaligus package npm `tgcloud-bot` (`src/` + CLI `tgcloud-bot sync`; `dist/` dibangun saat install/pack) supaya library bisa dipasang ke project tgcloud lain — lihat [Pasang di project lain](#pasang-di-project-lain).

## Struktur

```
src/
  lib/tgbot/                 library
    telegram/
      types_generated.ts     Bot API 10.5 — 425 tipe (Update, Message, Chat, ...)
      methods_generated.ts   Bot API 10.5 — 194 method (BotApi interface)
    sdk.d.ts                 deklarasi ambient modul `sdk`, `sdk/api`, `sdk/fetch`, `sdk/tasks`, `sdk/db`
    runtime.ts               interface Runtime (api, kv, cache, tasks, fetch, now)
    tgcloud_runtime.ts       satu-satunya file yang import 'sdk' (create_tgcloud_runtime)
    tgcloud.ts               entry live: create_bot(), create_tgcloud_runtime(), kelas error sdk
    types.ts                 UpdatePayloads, UpdateType, Context, Handler, Middleware, TgError
    context.ts               Context<T>: getter + shortcut reply/edit/session
    bot.ts                   Bot: router + middleware chain, handler(type) untuk tgcloud
    command.ts               parse_command, split_args
    filters.ts               chat_type, is_private, from_user, has_text, text_matches, ...
    keyboard.ts              inline/reply keyboard builder, callback_data <= 64 byte
    format.ts                escape HTML/MarkdownV2, html`` tag, split_text, truncate
    session.ts               SessionStore di kv/cache (scope chat/user/chat_user, ttl)
    conversation.ts          Conversation<T>: dialog multi-langkah di atas session
    ratelimit.ts             rate_limit middleware (atomic incr, window)
    errors.ts                is_bot_api_error, is_flood_wait, get_retry_after, with_retries
    keys.ts                  storage_key: sanitasi key kv/cache
    entry.ts                 define_handler, define_task, define_endpoint, reschedule
    index.ts                 barrel export murni (tanpa import 'sdk')
  lib/bot.ts                 bot contoh (semua fitur)
  handlers/                  message.ts, callback_query.ts, inline_query.ts
  tasks/remind.ts            contoh task (/remind)
  endpoints/me.ts            contoh endpoint Mini App
  schema.ts                  placeholder schema db
src/cli/tgcloud-bot.mjs      CLI: `tgcloud-bot sync [target] [--js-only|--ts-only]`
dist/                        build package npm (JS + .d.ts), gitignored — dibangun `npm run build:lib` / `prepare`
scripts/
  api.json                   spec Bot API mentah (PaulSonOfLars/telegram-bot-api-spec)
  generate-types.mjs         generator tipe + method
  postbuild-lib.mjs          rewrite import `.ts` → `.js` di dist + salin sdk.d.ts
test/                        test suite (node:test, mock `sdk` via module.registerHooks)
tsconfig.json                build contoh + library → tgcloud/
tsconfig.build.json          build library saja → dist/ (npm package)
tgcloud/                     hasil build contoh (gitignored) — inilah yang di-push
tgcloud.jsonc                konfigurasi project/schedules
```

## Pasang di project lain

Package `tgcloud-bot` (ESM, Node ≥ 20). Runtime tgcloud tidak bisa me-resolve import `node_modules` di dalam `tgcloud/`, jadi library di-vendor ke project tujuan lewat CLI:

```bash
# di project tujuan
npm install --save-dev github:SenpaiSeeker/tgcloud
npx tgcloud-bot sync
```

`sync` menyalin dua hal ke target (default: current directory):

| Sumber di package | Tujuan | Untuk |
|---|---|---|
| `dist/*.js` | `tgcloud/lib/tgbot/*.js` | project yang deploy JS langsung |
| `src/lib/tgbot/*.ts` | `src/lib/tgbot/*.ts` | project TS yang compile `src/` → `tgcloud/` |

Flag: `--js-only` (hanya `tgcloud/lib/tgbot`), `--ts-only` (hanya `src/lib/tgbot`), target lain: `npx tgcloud-bot sync ../bot-lain`. Sync idempotent — jalankan lagi setelah update library untuk menimpa file library.

### Mode TS (`src/` → `tgcloud/`)

`package.json` project tujuan: `"type": "module"`, devDependency `typescript` + `@types/node` (untuk tipe `console`). `tsconfig.json` minimal:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "types": ["node"],
    "rootDir": "src",
    "outDir": "tgcloud",
    "strict": true,
    "allowImportingTsExtensions": true,
    "rewriteRelativeImportExtensions": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "noEmitOnError": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts", "src/**/*.d.ts"]
}
```

```ts
// src/lib/bot.ts
import { callback_data, html, inline_button, inline_keyboard } from './tgbot/index.ts';
import { create_bot } from './tgbot/tgcloud.ts';

export const bot = create_bot({ username: 'MyBot' });

bot.command('start', async (ctx) => {
  await ctx.reply_html(html`<b>Halo, ${ctx.from?.first_name}</b>`, {
    reply_markup: inline_keyboard([[inline_button('Menu', callback_data('menu', 'open'))]]),
  });
});
```

```ts
// src/handlers/message.ts
import { bot } from '../lib/bot.ts';
export default bot.handler('message');
```

Build `tsc -p tsconfig.json` — library ikut ter-compile ke `tgcloud/lib/tgbot/`, lalu `npx tgcloud push`.

### Mode JS langsung

`npx tgcloud-bot sync --js-only`, lalu:

```js
// tgcloud/lib/bot.js
import { callback_data, html, inline_button, inline_keyboard } from './tgbot/index.js';
import { create_bot } from './tgbot/tgcloud.js';

export const bot = create_bot({ username: 'MyBot' });
```

```js
// tgcloud/handlers/message.js
import { bot } from '../lib/bot.js';
export default bot.handler('message');
```

### Import package langsung (test/script lokal)

- `import { html, Bot, Context, Conversation, ... } from 'tgcloud-bot'` — entry murni tanpa `sdk`, jalan di Node biasa.
- `import { create_bot, create_tgcloud_runtime, BotApiError } from 'tgcloud-bot/tgcloud'` — butuh modul `'sdk'` (hanya ada di runtime tgcloud atau saat di-mock).
- `import type { Update, Message, BotApi } from 'tgcloud-bot'` — tipe lengkap; deklarasi ambient `'sdk'` ikut terbawa di `dist/sdk.d.ts`.

Jangan import `'tgcloud-bot'` dari modul yang di-deploy ke tgcloud — runtime tidak resolve `node_modules`; di sana pakai salinan relatif hasil `sync`.

## Mulai

```bash
npm install
npx tgcloud login          # tempel token dari BotFather (menu Serverless)
npm run gen                # opsional — regenerate tipe dari scripts/api.json
npm run check              # typecheck + build (tgcloud/ + dist/) + 67 test
npm run deploy             # build + tgcloud push
npm run pack:check         # lihat isi tarball npm (`tgcloud-bot-*.tgz`)
```

Test cepat di cloud tanpa deploy penuh:

```bash
npm run run -- handlers/message '{"message_id":1,"date":1767000000,"chat":{"id":123,"type":"private"},"from":{"id":123,"is_bot":false,"first_name":"Ann"},"text":"/start"}'
```

## Contoh pemakaian

```ts
// src/lib/bot.ts
import { html, inline_button, inline_keyboard, callback_data } from './tgbot/index.ts';
import { create_bot } from './tgbot/tgcloud.ts';

export const bot = create_bot({ username: 'MyBot' });

bot.command('start', async (ctx) => {
  await ctx.reply_html(
    html`<b>Halo, ${ctx.from?.first_name}</b>`,
    { reply_markup: inline_keyboard([[inline_button('Bantuan', callback_data('menu', 'help'))]]) },
  );
});

bot.callback('menu', async (ctx) => {
  await ctx.answer();
  if (ctx.callback_parts[0] === 'help') await ctx.edit_html('<b>Bantuan</b>');
});

bot.on('inline_query', async (ctx) => {
  await ctx.api.answerInlineQuery({
    inline_query_id: ctx.payload.id,
    results: [{ type: 'article', id: 'echo', title: ctx.payload.query || 'kosong',
      input_message_content: { message_text: ctx.payload.query } }],
  });
});
```

```ts
// src/handlers/message.ts
import { bot } from '../lib/bot.ts';
export default bot.handler('message');     // → tgcloud/handlers/message.js
```

Handler menerima payload sesuai tipe update (`Message`, `CallbackQuery`, ...), `ctx.update` berisi `Update` lengkap dari tgcloud. `src/lib/bot.ts` di repo adalah bot contoh lengkap: `/start`, `/help`, `/ping`, `/id`, `/count` (session), `/feedback` (Conversation), `/remind` (task), `/keyboard`, callback `menu:*` dan `counter:*`, inline query, rate limit, fallback, error handler.

## Ringkasan API

| Area | Yang tersedia |
|------|---------------|
| Bot API | `ctx.api` bertipe `BotApi` penuh; parameter method tervalidasi compile-time (`BotApiParamsOf<M>`, `BotApiResultOf<M>`, `InputFile` dari `sdk`) |
| Context | `ctx.type/payload/update/from/chat/chat_id/user_id/text/caption/data/command/args`, `callback_rest`, `callback_parts`, `callback_match`, `hears_match`, `ctx.state` |
| Kirim | `reply`, `reply_html`, `reply_markdown`, `reply_rich` (rich message HTML/blocks), `reply_long` (auto-split 4096), `reply_photo/document/video/media_group/location`, `chat_action`, `answer`, `react` |
| Edit | `edit`, `edit_html`, `edit_markup`, `delete_message` |
| Router | `use`, `on(type\|types\|'*')`, `command(name\|names, fn, { include_edited })`, `hears(string\|RegExp)`, `callback(prefix\|RegExp\|predicate)`, `filter(pred, fn)`, `otherwise`, `catch`, `handler(type)`, `dispatch` |
| Middleware | `(ctx, next) => ...`; handler terminal kecuali memanggil `next()`; error ditangkap `bot.catch` |
| Session | `ctx.session<T>(name, { scope, ttl, storage, default })` → `get/peek/has/set/update/patch/clear`; disimpan di `kv` (default) atau `cache` |
| Conversation | langkah `{ prompt, extra, on_text }`, validasi dengan string error, `/cancel`, `on_done`, `start(ctx)`, `middleware()` |
| Rate limit | `rate_limit({ limit, window, prefix, storage, scope, key, on_limited })` |
| Keyboard | `inline_button`, `url_button`, `web_app_button`, `switch_inline_button`, `copy_button`, `inline_keyboard`, `reply_keyboard`, `remove_keyboard`, `force_reply`, `callback_data(ns, ...parts)` (encode + guard 64 byte), `parse_callback_data` |
| Format | `html\`...\`` (auto-escape), `raw`, `bold/italic/underline/strikethrough/spoiler/code/pre/link/mention`, `escape_html`, `escape_markdown_v2`, `split_text`, `truncate` |
| Filters | `chat_type`, `is_private`, `is_group`, `is_channel`, `from_user`, `chat_id_is`, `has_text`, `has_caption`, `has_photo`, `has_document`, `has_video`, `has_voice`, `has_audio`, `has_animation`, `has_sticker`, `has_location`, `has_contact`, `has_poll`, `has_dice`, `is_reply`, `is_forwarded`, `is_bot_command`, `text_matches`, `command_is`, `is_chat_admin` |
| Error | `is_bot_api_error`, `is_flood_wait`, `get_retry_after`, `is_blocked_by_user`, `get_migrate_to_chat_id`, `error_message`, `safe_call`, `with_retries` |
| Entry | `define_handler`, `define_task`, `define_endpoint`, `reschedule(runtime, ctx, input, { delay\|at })`, `task_meta` |
| Util | `storage_key`, `is_valid_storage_key`, `safe_key_part`, `fnv1a_hex`, `parse_command`, `split_args` |

## Catatan runtime tgcloud

- **Tanpa timer**: satu-satunya cara menunda kerja adalah `runtime.tasks.enqueue(name, input, { delay })` atau `{ at }`, maksimal 24 jam ke depan dan 10 enqueue per run. Task berjalan sekali; untuk lanjut/retry, panggil `reschedule()` dari dalam task.
- **kv/cache**: key 1–128 karakter `[A-Za-z0-9_-.:/]`, value ≤ 64 KB, ttl 1–2.592.000 detik. `storage_key()` dan `ctx.session()` sudah menyanitasi key; `incr` atomik dipakai rate limiter.
- **cache** bisa di-evict; session default ke `kv` yang durable.
- `handlers/`, `tasks/`, `endpoints/` hanya satu level, namanya mengikuti tipe update / nama task / nama endpoint. Subfolder hanya boleh di `lib/`.
- Bot API yang di-generate adalah **10.5 (22 November 2026)** — termasuk `setMessageReaction`, `guest_message`, `widget_query`, `managed_bot`, `subscription`, dll.
- Regenerate tipe: ganti `scripts/api.json`, lalu `npm run gen`.

## Test

`npm test` menjalankan build (`tgcloud/` + `dist/`) lalu 67 test `node:test` (Node 26, native TS):

- unit: format, command, keyboard/callback_data, keys, session, context, errors, filters, entry (`define_*`, `reschedule`), `create_bot`
- router: urutan middleware, short-circuit, command/mention, `hears`, callback prefix/RegExp/predicate, fallback, error handler
- conversation: langkah, validasi, cancel, pass-through command lain, per-user + ttl
- rate limit: per user, global, custom key, kv vs cache
- **package**: bentuk `package.json` (`exports`, `bin`, `files`), deklarasi `dist/*.d.ts` memakai specifier `.js` + reference `sdk.d.ts`, entry murni `dist/index.js` tanpa `sdk`, entry `dist/tgcloud.js`, dan CLI `tgcloud-bot sync` (`--js-only`, `--ts-only`, copy JS + TS ke target)
- **compiled**: meng-import langsung `tgcloud/handlers/*.js`, `tgcloud/tasks/remind.js`, `tgcloud/endpoints/me.js` dan menjalankan alur `/start`, callback, percakapan feedback, inline query, `/remind` + task, endpoint — dengan `sdk` di-mock lewat `module.registerHooks` (`test/setup.ts`).

## Deploy

```bash
npm run deploy             # tsc → tgcloud/, lalu tgcloud push
```

Contoh schedule di `tgcloud.jsonc`:

```jsonc
{
  "schedules": {
    "daily-digest": { "task": "digest", "cron": "0 6 * * *" }
  }
}
```
