import { define_endpoint } from '../lib/tgbot/index.ts';

type MeInput = {
  echo?: string;
};

// endpoints/me.js — called from a Mini App via Telegram.WebApp.Serverless.call('me', input).
// ctx.initData is verified by the platform; there is no public HTTP surface to protect.
export default define_endpoint<MeInput>((input, ctx) => {
  const user = ctx.initData?.user;
  return {
    user_id: user?.id ?? null,
    first_name: user?.first_name ?? null,
    echo: input.echo ?? null,
    auth_date: ctx.initData?.auth_date ?? null,
  };
});
