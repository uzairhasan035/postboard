// GET|POST /api/cron/publish-due — the 15-minute auto-publisher
// endpoint. It is a plain HTTP endpoint on purpose: there is NO cron in
// vercel.json, because Vercel's Hobby plan rejects any cron schedule
// more frequent than daily. Instead the free external service
// cron-job.org pings this URL every 15 minutes (see README step 6).
//
// CRON_SECRET is accepted BOTH ways, because cron-job.org's free tier
// cannot always send custom headers:
//   - header: "Authorization: Bearer <CRON_SECRET>" (or
//     "x-cron-secret: <CRON_SECRET>"), and
//   - query parameter: ?secret=<CRON_SECRET>
// When CRON_SECRET is set, a request with neither is rejected.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDb } from "../../server/db.js";
import { envFromProcess } from "../../server/env.js";
import { publishDuePosts } from "../../server/publish.js";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const env = envFromProcess();
  const secret = env.CRON_SECRET;
  if (secret) {
    const authHeader = req.headers.authorization ?? "";
    const cronHeader = req.headers["x-cron-secret"];
    const headerOk =
      authHeader === `Bearer ${secret}` ||
      (Array.isArray(cronHeader) ? cronHeader[0] : cronHeader) === secret;
    const queryOk =
      typeof req.query.secret === "string" && req.query.secret === secret;
    if (!headerOk && !queryOk) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }
  }
  try {
    const { dispatched } = await publishDuePosts(getDb(env), env);
    res.status(200).json({ ok: true, dispatched });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Publisher failed.",
    });
  }
}
