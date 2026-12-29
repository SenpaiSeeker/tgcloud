import { define_task } from '../lib/tgbot/index.ts';
import { create_tgcloud_runtime } from '../lib/tgbot/tgcloud.ts';

type RemindInput = {
  chat_id: number;
  text: string;
};

const runtime = create_tgcloud_runtime();

// tasks/remind.js — enqueued by /remind with { delay } and run in the background.
export default define_task<RemindInput>(async (input, ctx) => {
  try {
    await runtime.api.sendMessage({
      chat_id: input.chat_id,
      text: `Pengingat: ${input.text}`,
    });
  } catch (err) {
    console.error('[remind] failed:', ctx.task?.name, err);
    throw err;
  }
});
