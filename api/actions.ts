// PostBoard API on Vercel — serverless functions.
//
// Vercel serves each file in api/ as its own function, so from the
// browser everything is same-origin, exactly as in the Muse original:
//
//   POST /api/actions            -> api/actions.ts (the one RPC endpoint)
//   POST /api/setup              -> api/setup.ts (one-time seed,
//                                     secret-guarded)
//   GET|HEAD /api/media          -> api/media.ts (serves stored media
//                                     from the private Blob store)
//   GET|POST /api/cron/publish-due -> api/cron/publish-due.ts (the
//                                     15-minute auto-publisher endpoint,
//                                     pinged by the free cron-job.org
//                                     service)
//
// There is deliberately NO cron in vercel.json: Vercel's Hobby plan
// rejects any cron schedule more frequent than daily, so the 15-minute
// publisher is triggered from outside instead (see README step 6).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { runAction } from "../server/actions.js";
import { envFromProcess } from "../server/env.js";

/* ------------------------------------------------------------------ */
/* POST /api/actions — the single RPC endpoint the client talks to:    */
/* POST { action, args } and get back { result } or { error }.         */
/* ------------------------------------------------------------------ */

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  const body = (req.body ?? {}) as { action?: unknown; args?: unknown };
  const action = typeof body.action === "string" ? body.action : "";
  if (!action) {
    res.status(400).json({ error: "Missing action." });
    return;
  }
  try {
    const result = await runAction(
      action,
      body.args ?? {},
      envFromProcess(),
    );
    res.status(200).json({ result });
  } catch (e) {
    const message =
      e instanceof Error
        ? e.message
        : "Something went wrong. Please try again.";
    res.status(400).json({ error: message });
  }
}
