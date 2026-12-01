// POST /api/setup — one-time database setup. Guarded by SETUP_SECRET
// (header "x-setup-secret", or "?secret=" — the same value). Loads the
// starting data into Firestore (server/seed.ts) — the same 2 groups,
// 3 channels and 6 library videos as the Muse original, unclaimed until
// the owner signs in with Google. Firestore needs no table creation:
// collections appear with their first document, so "setup" is just the
// seed. Safe to call again: the seed only writes a row when no row with
// that name/title exists yet, so re-running never duplicates data or
// overwrites edits.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDb } from "../server/db.js";
import { envFromProcess } from "../server/env.js";
import { ensureSeed } from "../server/seed.js";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  const env = envFromProcess();
  const secret = env.SETUP_SECRET;
  if (!secret) {
    res.status(500).json({
      error:
        "SETUP_SECRET is not set. Add it to the Vercel project's environment variables, redeploy, then call this endpoint once (see README).",
    });
    return;
  }
  const headerValue = req.headers["x-setup-secret"];
  const given =
    (Array.isArray(headerValue) ? headerValue[0] : headerValue) ??
    (typeof req.query.secret === "string" ? req.query.secret : undefined);
  if (given !== secret) {
    res.status(401).json({ error: "Wrong setup secret." });
    return;
  }
  try {
    await ensureSeed(getDb(env));
    res.status(200).json({
      ok: true,
      message:
        "Starting data loaded into Firestore (2 groups, 3 channels, 6 library videos). Sign in with the owner's Google account to claim them.",
    });
  } catch (err) {
    res
      .status(500)
      .json({ error: err instanceof Error ? err.message : "Setup failed." });
  }
}
