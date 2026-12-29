// Example bot built entirely on tgcloud-bot (src/lib/tgbot) — compiled into tgcloud/.
import {
  Conversation,
  callback_data,
  html,
  inline_button,
  inline_keyboard,
  is_bot_api_error,
  rate_limit,
  remove_keyboard,
  reply_keyboard,
  split_args,
  url_button,
  type Context,
  type InlineQueryResult,
} from './tgbot/index.ts';
import { create_bot } from './tgbot/tgcloud.ts';

export const bot = create_bot();

// ------------------------------------------------------------------ helpers

const counter_store = (ctx: Context<any>) =>
  ctx.session<{ count: number }>('counter', { default: () => ({ count: 0 }) });

const main_menu = () =>
  inline_keyboard([
    [inline_button('Bantuan', callback_data('menu', 'help')), inline_button('Counter', callback_data('menu', 'counter'))],
    [url_button('Telegram Serverless', 'https://core.telegram.org/bots/serverless/')],
  ]);

const welcome_text = (ctx: Context<any>): string =>
  html`<b>Halo, ${ctx.from?.first_name ?? 'teman'}!</b>

Bot contoh untuk library <code>tgcloud-bot</code> di Telegram Serverless.
Pilih menu di bawah atau ketik /help.`;

const help_text = (): string =>
  html`<b>Daftar perintah</b>

/start — buka menu
/help — bantuan ini
/ping — cek bot hidup
/id — lihat chat id &amp; user id
/count — counter tersimpan di kv
/feedback — kirim feedback (contoh percakapan)
/remind &lt;detik&gt; &lt;pesan&gt; — pengingat lewat task
/keyboard — contoh reply keyboard
/removekeyboard — hapus reply keyboard
/cancel — batalkan percakapan`;

async function render_counter(ctx: Context<any>): Promise<void> {
  const state = await counter_store(ctx).get();
  const markup = inline_keyboard([
    [inline_button('+1', callback_data('counter', 'inc')), inline_button('Reset', callback_data('counter', 'reset'))],
    [inline_button('« Kembali', callback_data('menu', 'start'))],
  ]);
  try {
    await ctx.edit_html(html`<b>Counter kamu:</b> ${state.count}`, { reply_markup: markup });
  } catch (err) {
    // "message is not modified" / message too old — harmless for a demo.
    if (!is_bot_api_error(err)) throw err;
  }
}

// ------------------------------------------------------------------ middleware

bot.use(
  rate_limit({
    limit: 20,
    window: 60,
    prefix: 'demo',
    on_limited: 'Terlalu cepat. Tunggu sebentar ya.',
  }),
);

// ------------------------------------------------------------------ feedback conversation

interface Feedback {
  name: string;
  message: string;
}

const feedback = new Conversation<Feedback>({
  name: 'feedback',
  session: { ttl: 900, scope: 'chat_user' },
  cancel_commands: ['cancel', 'batal'],
  cancel_text: 'Feedback dibatalkan.',
  non_text_text: 'Kirim dalam bentuk teks ya.',
  steps: [
    {
      prompt: 'Siapa nama kamu? (atau /batal)',
      on_text: (_ctx, text, data) => {
        const name = text.trim();
        if (name.length < 2) return 'Nama minimal 2 karakter. Coba lagi:';
        data.name = name;
      },
    },
    {
      prompt: (_ctx, data) => `Halo ${data.name}, tulis feedback kamu:`,
      on_text: (_ctx, text, data) => {
        const message = text.trim();
        if (message.length < 3) return 'Feedback terlalu pendek. Coba lagi:';
        data.message = message;
      },
    },
  ],
  on_done: async (ctx, data) => {
    await ctx.reply_html(html`Terima kasih, <b>${data.name}</b>! Feedback kamu tersimpan:\n<i>${data.message}</i>`);
    await ctx.session<Feedback>('feedback_last').set(data);
  },
  on_cancel: async (ctx) => {
    await ctx.reply('Dibatalkan.');
  },
});

bot.use(feedback.middleware());

// ------------------------------------------------------------------ commands

bot.command('start', async (ctx) => {
  await ctx.reply_html(welcome_text(ctx), { reply_markup: main_menu() });
});

bot.command('help', async (ctx) => {
  await ctx.reply_html(help_text(), {
    reply_markup: inline_keyboard([[inline_button('Menu', callback_data('menu', 'start'))]]),
  });
});

bot.command('ping', async (ctx) => {
  const started = Date.now();
  const sent = await ctx.reply('Pong!');
  const ms = Date.now() - started;
  await ctx.api.editMessageText({
    chat_id: sent.chat.id,
    message_id: sent.message_id,
    text: `Pong! ${ms} ms`,
  });
});

bot.command('id', async (ctx) => {
  await ctx.reply_html(
    html`Chat ID: <code>${ctx.chat_id ?? '-'}</code>
User ID: <code>${ctx.user_id ?? '-'}</code>
Tipe chat: <code>${ctx.chat?.type ?? '-'}</code>`,
  );
});

bot.command('count', async (ctx) => {
  const state = await counter_store(ctx).get();
  await ctx.reply_html(html`<b>Counter kamu:</b> ${state.count}`, {
    reply_markup: inline_keyboard([
      [inline_button('+1', callback_data('counter', 'inc')), inline_button('Reset', callback_data('counter', 'reset'))],
    ]),
  });
});

bot.command('feedback', async (ctx) => {
  await feedback.start(ctx);
});

bot.command('cancel', async (ctx) => {
  await ctx.reply('Tidak ada percakapan yang sedang berjalan.');
});

bot.command('remind', async (ctx) => {
  const parts = split_args(ctx.args ?? '');
  const seconds = Number(parts[0]);
  const text = parts.slice(1).join(' ');
  if (!Number.isInteger(seconds) || seconds < 1 || !text) {
    await ctx.reply('Format: /remind <detik> <pesan>\nContoh: /remind 60 minum air');
    return;
  }
  if (seconds > 86400) {
    await ctx.reply('Maksimal 24 jam (86400 detik) karena batas antrean task.');
    return;
  }
  if (ctx.chat_id === undefined || !ctx.runtime.tasks) {
    await ctx.reply('Task queue tidak tersedia di runtime ini.');
    return;
  }
  await ctx.runtime.tasks.enqueue('remind', { chat_id: ctx.chat_id, text }, { delay: seconds });
  await ctx.reply(`Oke, aku ingatkan dalam ${seconds} detik.`);
});

bot.command('keyboard', async (ctx) => {
  await ctx.reply('Pakai keyboard di bawah:', {
    reply_markup: reply_keyboard([['Menu', 'Info'], ['/help']], {
      resize_keyboard: true,
      input_field_placeholder: 'Ketik pesan...',
    }),
  });
});

bot.command('removekeyboard', async (ctx) => {
  await ctx.reply('Keyboard dihapus.', { reply_markup: remove_keyboard() });
});

bot.hears('Menu', async (ctx) => {
  await ctx.reply_html(welcome_text(ctx), { reply_markup: main_menu() });
});

bot.hears('Info', async (ctx) => {
  await ctx.reply('Library: tgcloud-bot (TypeScript). Runtime: Telegram Serverless.');
});

// ------------------------------------------------------------------ callbacks

bot.callback('menu', async (ctx) => {
  const section = ctx.callback_parts[0] ?? 'start';
  await ctx.answer();
  if (section === 'help') {
    await ctx.edit_html(help_text(), {
      reply_markup: inline_keyboard([[inline_button('« Kembali', callback_data('menu', 'start'))]]),
    });
    return;
  }
  if (section === 'counter') {
    await render_counter(ctx);
    return;
  }
  await ctx.edit_html(welcome_text(ctx), { reply_markup: main_menu() });
});

bot.callback('counter', async (ctx) => {
  const action = ctx.callback_parts[0];
  const store = counter_store(ctx);
  if (action === 'reset') {
    await store.set({ count: 0 });
    await ctx.answer('Counter direset');
  } else {
    const state = await store.update((draft) => {
      draft.count += 1;
    });
    await ctx.answer(`Counter: ${state.count}`);
  }
  await render_counter(ctx);
});

// ------------------------------------------------------------------ inline mode

bot.on('inline_query', async (ctx) => {
  const query = ctx.payload.query.trim();
  const results: InlineQueryResult[] = [
    {
      type: 'article',
      id: 'echo',
      title: query ? `Kirim: ${query}` : 'Kirim pesan kosong',
      description: 'Kirim teks ini lewat inline mode',
      input_message_content: { message_text: query || '(kosong)' },
    },
  ];
  await ctx.api.answerInlineQuery({ inline_query_id: ctx.payload.id, results, cache_time: 5 });
});

// ------------------------------------------------------------------ fallback + errors

bot.otherwise(async (ctx) => {
  if (ctx.type === 'callback_query') {
    await ctx.answer('Tombol sudah kedaluwarsa.');
    return;
  }
  if (ctx.text !== undefined) {
    await ctx.reply(`Kamu bilang: ${ctx.text}`);
  }
});

bot.catch(async (err, ctx) => {
  console.error('[bot] handler error:', err);
  try {
    if (ctx.chat_id !== undefined) await ctx.reply('Maaf, terjadi kesalahan.');
  } catch {
    // ignore secondary failures
  }
});
