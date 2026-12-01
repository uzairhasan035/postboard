// PostBoard's 15-minute auto-publisher trigger.
//
// This is a standalone Cloudflare Worker whose only job is the Cron
// Trigger in its wrangler.toml (*/15 * * * * — every 15 minutes, free
// on Cloudflare's free plan). Each tick it POSTs to the PostBoard
// Pages site's /api/cron/publish-due endpoint, which does the actual
// publishing work — the same split the Muse version has between its
// schedule and its publisher.
//
// Configuration (Worker → Settings → Variables and Secrets):
//   POSTBOARD_URL — the Pages site's address, e.g.
//                   https://postboard.pages.dev (plain variable)
//   CRON_SECRET   — secret; must exactly match the CRON_SECRET set on
//                   the Pages project, and is sent as a Bearer token.

interface CronEnv {
  POSTBOARD_URL?: string;
  CRON_SECRET?: string;
}

export default {
  async scheduled(
    _event: ScheduledEvent,
    env: CronEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const base = (env.POSTBOARD_URL ?? "").replace(/\/+$/, "");
        if (!base) {
          console.error(
            "POSTBOARD_URL is not set on the cron Worker — set it to the PostBoard Pages site's address.",
          );
          return;
        }
        const res = await fetch(`${base}/api/cron/publish-due`, {
          method: "POST",
          headers: env.CRON_SECRET
            ? { authorization: `Bearer ${env.CRON_SECRET}` }
            : {},
        });
        const text = await res.text();
        console.log(`publish-due -> ${res.status} ${text.slice(0, 300)}`);
      })(),
    );
  },

  // Visiting the Worker directly just explains what it is; the real
  // work happens on the Cron Trigger above.
  async fetch(): Promise<Response> {
    return new Response(
      "PostBoard publisher cron — a Cloudflare Workers Cron Trigger POSTs to the PostBoard site's /api/cron/publish-due every 15 minutes.",
      { headers: { "content-type": "text/plain" } },
    );
  },
};
