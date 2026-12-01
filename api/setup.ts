// One-time database setup: POST /api/setup with header
// "x-setup-secret: <SETUP_SECRET>" loads the starting data into
// Firestore (server/seed.ts) — the same 2 groups, 3 channels and 6
// library videos as the Muse original, unclaimed until the owner
// signs in with Google, exactly like the original's first sign-in.
//
// Firestore needs no table creation: collections appear with their
// first document, so "setup" is just the seed. Safe to call again:
// the seed only writes a row when no row with that name/title exists
// yet, so re-running never duplicates data or overwrites edits.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDb } from "../server/db";
import { ensureSeed } from "../server/seed";

export const config = { maxDuration: 60 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  const secret = process.env.SETUP_SECRET;
  if (!secret) {
    res.status(500).json({
      error:
        "SETUP_SECRET is not set. Add it in the Vercel project's Environment Variables, redeploy, then call this endpoint once (see README).",
    });
    return;
  }
  if (req.headers["x-setup-secret"] !== secret) {
    res.status(401).json({ error: "Wrong setup secret." });
    return;
  }
  try {
    await ensureSeed(getDb());
    res.status(200).json({
      ok: true,
      message:
        "Starting data loaded into Firestore (2 groups, 3 channels, 6 library videos). Sign in with the owner's Google account to claim them.",
    });
  } catch (e) {
    res
      .status(500)
      .json({ error: e instanceof Error ? e.message : "Setup failed." });
  }
}
