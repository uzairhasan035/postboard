// PostBoard API — Firebase Cloud Functions (1st-generation HTTPS
// functions, the kind the free Spark plan carries; no Blaze plan, no
// Cloud Scheduler, no payment method).
//
// Firebase Hosting (see firebase.json) rewrites the site's API paths to
// these functions, so from the browser everything is same-origin,
// exactly as in the Muse original:
//
//   POST /api/actions            -> actions    (the one RPC endpoint)
//   POST /api/setup              -> setup      (one-time seed, secret-guarded)
//   GET|POST /api/cron/publish-due -> publishDue (15-minute auto-publisher,
//                                     pinged by the free cron-job.org
//                                     service — NOT Cloud Scheduler)
//   GET  /media/<key>            -> media      (streams Firebase Storage
//                                     uploads back under /media/…)
import * as functions from "firebase-functions/v1";
import { runAction } from "./server/actions";
import { getDb } from "./server/db";
import { envFromProcess, type PostBoardEnv } from "./server/fb-env";
import { publishDuePosts } from "./server/publish";
import { ensureSeed } from "./server/seed";
import { readMedia } from "./server/storage";

// Media uploads arrive as base64 JSON bodies (same as the Muse
// original); the default 10 MB request limit of 1st-gen functions is
// raised so ordinary clips pass. Very large videos can still hit
// platform limits — the README notes this honestly; the six library
// videos are static Hosting files and are not affected.
const REGION = "us-central1";
const RUNTIME = { memory: "512MB" as const, timeoutSeconds: 120 };

function env(): PostBoardEnv {
  return envFromProcess();
}

/* ------------------------------------------------------------------ */
/* POST /api/actions — the single RPC endpoint the client talks to:    */
/* POST { action, args } and get back { result } or { error }.         */
/* ------------------------------------------------------------------ */

export const actions = functions
  .region(REGION)
  .runWith(RUNTIME)
  .https.onRequest(async (req, res) => {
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
      const result = await runAction(action, body.args ?? {}, env());
      res.status(200).json({ result });
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.";
      res.status(400).json({ error: message });
    }
  });

/* ------------------------------------------------------------------ */
/* POST /api/setup — one-time database setup. Guarded by SETUP_SECRET  */
/* (header "x-setup-secret", or "?secret=" — the same value). Loads    */
/* the starting data into Firestore (server/seed.ts) — the same        */
/* 2 groups, 3 channels and 6 library videos as the Muse original,    */
/* unclaimed until the owner signs in with Google. Firestore needs no  */
/* table creation: collections appear with their first document, so    */
/* "setup" is just the seed. Safe to call again: the seed only writes  */
/* a row when no row with that name/title exists yet, so re-running    */
/* never duplicates data or overwrites edits.                          */
/* ------------------------------------------------------------------ */

export const setup = functions
  .region(REGION)
  .runWith(RUNTIME)
  .https.onRequest(async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed." });
      return;
    }
    const e = env();
    const secret = e.SETUP_SECRET;
    if (!secret) {
      res.status(500).json({
        error:
          "SETUP_SECRET is not set. Add it to the Functions environment (functions/.env.postboard-e3752 or the GitHub repo secrets), redeploy, then call this endpoint once (see README).",
      });
      return;
    }
    const given =
      req.get("x-setup-secret") ??
      (typeof req.query.secret === "string" ? req.query.secret : undefined);
    if (given !== secret) {
      res.status(401).json({ error: "Wrong setup secret." });
      return;
    }
    try {
      await ensureSeed(getDb(e));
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
  });

/* ------------------------------------------------------------------ */
/* GET|POST /api/cron/publish-due — the 15-minute auto-publisher       */
/* endpoint. It is a plain HTTP endpoint on purpose: Firebase's own    */
/* scheduler (Cloud Scheduler) is not used, so nothing here needs the  */
/* Blaze plan. Instead the free external service cron-job.org pings    */
/* this URL every 15 minutes (see README step 7).                      */
/*                                                                     */
/* CRON_SECRET is accepted BOTH ways, because cron-job.org's free tier */
/* cannot always send custom headers:                                  */
/*   - header: "Authorization: Bearer <CRON_SECRET>" (or               */
/*     "x-cron-secret: <CRON_SECRET>"), and                            */
/*   - query parameter: ?secret=<CRON_SECRET>                          */
/* When CRON_SECRET is set, a request with neither is rejected.        */
/* ------------------------------------------------------------------ */

export const publishDue = functions
  .region(REGION)
  .runWith(RUNTIME)
  .https.onRequest(async (req, res) => {
    const e = env();
    const secret = e.CRON_SECRET;
    if (secret) {
      const auth = req.get("authorization") ?? "";
      const headerOk =
        auth === `Bearer ${secret}` ||
        req.get("x-cron-secret") === secret;
      const queryOk =
        typeof req.query.secret === "string" && req.query.secret === secret;
      if (!headerOk && !queryOk) {
        res.status(401).json({ error: "Unauthorized." });
        return;
      }
    }
    try {
      const { dispatched } = await publishDuePosts(getDb(e));
      res.status(200).json({ ok: true, dispatched });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Publisher failed.",
      });
    }
  });

/* ------------------------------------------------------------------ */
/* GET /media/<key> — serves media uploads back from Firebase          */
/* Storage: Hosting rewrites /media/** here, and the object stored     */
/* under <key> in the default bucket (uploads live under "uploads/…",  */
/* written by server/storage.ts) is streamed with its stored content   */
/* type. Keys are unguessable timestamp+random names, the same         */
/* exposure model as the previous editions' blob URLs, and the bucket  */
/* itself stays private (Admin SDK access bypasses storage rules).    */
/* ------------------------------------------------------------------ */

export const media = functions
  .region(REGION)
  .runWith(RUNTIME)
  .https.onRequest(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.status(405).send("Method not allowed.");
      return;
    }
    // req.path is the path as the visitor asked for it (Hosting passes
    // the original /media/… path through the rewrite).
    const rawPath = (req.path ?? "").replace(/^\/+/, "");
    const key = rawPath.startsWith("media/")
      ? decodeURIComponent(rawPath.slice("media/".length))
      : "";
    if (!key || key.includes("..")) {
      res.status(404).send("Not found.");
      return;
    }
    try {
      const obj = await readMedia(env(), key);
      if (!obj) {
        res.status(404).send("Not found.");
        return;
      }
      res.set("content-type", obj.contentType);
      res.set("cache-control", "public, max-age=31536000, immutable");
      res.set("content-length", String(obj.data.length));
      if (req.method === "HEAD") res.status(200).end();
      else res.status(200).send(obj.data);
    } catch (err) {
      res
        .status(500)
        .send(err instanceof Error ? err.message : "Media failed.");
    }
  });
