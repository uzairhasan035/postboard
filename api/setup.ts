// One-time database setup: POST /api/setup with header
// "x-setup-secret: <SETUP_SECRET>" creates the tables (db/schema.sql) and
// loads the starting data (db/seed.sql) — the same 2 groups, 3 channels
// and 6 library videos as the Muse original, unclaimed until the owner
// signs in with Google, exactly like the original's first sign-in.
//
// Safe to call again: schema uses IF NOT EXISTS and the seed only inserts
// a row when no row with that name/title exists yet, so re-running never
// duplicates data or overwrites edits.
import { neon } from "@neondatabase/serverless";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { SCHEMA_SQL, SEED_SQL } from "../server/sql";

export const config = { maxDuration: 60 };

function splitStatements(sqlText: string): string[] {
  const noComments = sqlText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  return noComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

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
  const url = process.env.DATABASE_URL;
  if (!url) {
    res.status(500).json({ error: "DATABASE_URL is not set." });
    return;
  }
  try {
    const sql = neon(url);
    for (const stmt of splitStatements(SCHEMA_SQL)) await sql.query(stmt);
    for (const stmt of splitStatements(SEED_SQL)) await sql.query(stmt);
    res.status(200).json({
      ok: true,
      message:
        "Tables created and starting data loaded (2 groups, 3 channels, 6 library videos). Sign in with the owner's Google account to claim them.",
    });
  } catch (e) {
    res
      .status(500)
      .json({ error: e instanceof Error ? e.message : "Setup failed." });
  }
}
