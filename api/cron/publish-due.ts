// The 15-minute auto-publisher. vercel.json schedules this endpoint with
// Vercel Cron (*/15 * * * *); it publishes every queued/scheduled post
// whose time has arrived — the same job the Muse version runs on its own
// 15-minute schedule.
//
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when the CRON_SECRET
// env var is set; when it is set here, anything else is rejected.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDb } from "../../server/db";
import { publishDuePosts } from "../../server/publish";

export const config = { maxDuration: 300 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: "Unauthorized." });
    return;
  }
  try {
    const { dispatched } = await publishDuePosts(getDb());
    res.status(200).json({ ok: true, dispatched });
  } catch (e) {
    res
      .status(500)
      .json({ error: e instanceof Error ? e.message : "Publisher failed." });
  }
}
