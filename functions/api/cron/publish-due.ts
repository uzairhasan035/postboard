// The 15-minute auto-publisher endpoint. The separate Cron Worker
// (cron-publisher/, a free Cloudflare Workers Cron Trigger set to
// */15 * * * *) POSTs here every 15 minutes; this endpoint publishes
// every queued/scheduled post whose time has arrived — the same job
// the Muse version runs on its own 15-minute schedule.
//
// The Cron Worker sends "Authorization: Bearer <CRON_SECRET>"; when
// CRON_SECRET is set here, anything else is rejected. This is a
// Cloudflare Pages Function (a Worker).
import type { PagesFunction } from "@cloudflare/workers-types";
import type { PostBoardEnv } from "../../../server/cf-env";
import { getDb } from "../../../server/db";
import { publishDuePosts } from "../../../server/publish";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const onRequest: PagesFunction<PostBoardEnv> = async ({
  request,
  env,
}) => {
  const secret = env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return json({ error: "Unauthorized." }, 401);
  }
  try {
    const { dispatched } = await publishDuePosts(getDb(env));
    return json({ ok: true, dispatched });
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "Publisher failed." },
      500,
    );
  }
};
