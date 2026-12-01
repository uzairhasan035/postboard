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
// This is a Cloudflare Pages Function (a Worker).
import type { PagesFunction } from "@cloudflare/workers-types";
import type { PostBoardEnv } from "../../server/cf-env";
import { getDb } from "../../server/db";
import { ensureSeed } from "../../server/seed";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const onRequestPost: PagesFunction<PostBoardEnv> = async ({
  request,
  env,
}) => {
  const secret = env.SETUP_SECRET;
  if (!secret) {
    return json(
      {
        error:
          "SETUP_SECRET is not set. Add it in the Cloudflare Pages project's environment variables, redeploy, then call this endpoint once (see README).",
      },
      500,
    );
  }
  if (request.headers.get("x-setup-secret") !== secret) {
    return json({ error: "Wrong setup secret." }, 401);
  }
  try {
    await ensureSeed(getDb(env));
    return json({
      ok: true,
      message:
        "Starting data loaded into Firestore (2 groups, 3 channels, 6 library videos). Sign in with the owner's Google account to claim them.",
    });
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "Setup failed." },
      500,
    );
  }
};
