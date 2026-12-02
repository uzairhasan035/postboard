// Environment configuration for the standalone Vercel deployment.
//
// Every value arrives through `process.env` inside Vercel's serverless
// functions. Values are set on the Vercel project (Settings →
// Environment Variables — see README and .env.example); for local
// development they can live in a `.env.local` file (git-ignored, never
// committed). Secrets are never in this repo and never hard-coded.
//
//   FIREBASE_PROJECT_ID    — the PostBoard Firebase project id
//                            (postboard-e3752)
//   FIREBASE_CLIENT_EMAIL  — the service account's client_email
//   FIREBASE_PRIVATE_KEY   — the service account's private_key (secret)
//   BLOB_READ_WRITE_TOKEN  — Vercel Blob token for media uploads;
//                            Vercel sets it automatically when a Blob
//                            store is connected to the project
//   GOOGLE_CLIENT_ID       — public Google OAuth client ID (optional if
//                            the login-screen setup form is used instead)
//   SETUP_SECRET           — guards the one-time /api/setup call (secret)
//   CRON_SECRET            — guards /api/cron/publish-due; cron-job.org
//                            sends it as a header or ?secret= (secret)
//   OPENAI_API_KEY         — optional, enables the AI Assistant
//   OPENAI_MODEL           — optional, defaults to gpt-4o-mini
import type { Db } from "./db.js";
import { COLLECTIONS } from "./schema.js";

export interface PostBoardEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  BLOB_READ_WRITE_TOKEN?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SETUP_SECRET?: string;
  CRON_SECRET?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  /** Vercel sets this automatically in every serverless function: the
   * deployment's own host (e.g. postboard-delta-….vercel.app). It is
   * how the publish path reaches the site's own static files. */
  VERCEL_URL?: string;
  /** Optional explicit override for the site's public origin. */
  SITE_URL?: string;
}

/** Builds the env object from the function's process.env. */
export function envFromProcess(): PostBoardEnv {
  const e = process.env;
  return {
    FIREBASE_PROJECT_ID: e.FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL: e.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: e.FIREBASE_PRIVATE_KEY,
    BLOB_READ_WRITE_TOKEN: e.BLOB_READ_WRITE_TOKEN,
    GOOGLE_CLIENT_ID: e.GOOGLE_CLIENT_ID,
    VITE_GOOGLE_CLIENT_ID: e.VITE_GOOGLE_CLIENT_ID,
    SETUP_SECRET: e.SETUP_SECRET,
    CRON_SECRET: e.CRON_SECRET,
    OPENAI_API_KEY: e.OPENAI_API_KEY,
    OPENAI_MODEL: e.OPENAI_MODEL,
    VERCEL_URL: e.VERCEL_URL,
    SITE_URL: e.SITE_URL,
  };
}

/**
 * The site's own public origin, used when the server needs the bytes of
 * a static file deployed with the site (the seeded library videos in
 * client/public/library/). A SITE_URL env var wins when set; otherwise
 * Vercel's own VERCEL_URL (always set in a deployed function) gives
 * the deployment host; the production address is the last resort, for
 * local runs where neither is set. Nothing here is a secret — it is
 * the site's public address.
 */
export function siteOrigin(env: PostBoardEnv): string {
  const configured = (env.SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//.test(configured)) return configured;
  const vercel = (env.VERCEL_URL ?? "").trim().replace(/\/+$/, "");
  if (vercel) return `https://${vercel}`;
  return "https://postboard-delta.vercel.app";
}

/**
 * The Google OAuth client ID for Sign in with Google — the same one-time
 * Google Cloud setup as the Muse version, with this deployment's own
 * address added under Authorized JavaScript origins. When the env var
 * is set it wins; otherwise the value saved from the login screen's
 * setup form (settings collection) is used, so both setup paths from
 * the original keep working.
 */
export async function getGoogleClientId(
  db: Db,
  env: PostBoardEnv,
): Promise<string | null> {
  const fromEnv = (
    env.GOOGLE_CLIENT_ID ??
    env.VITE_GOOGLE_CLIENT_ID ??
    ""
  ).trim();
  if (fromEnv) return fromEnv;
  const snap = await db
    .collection(COLLECTIONS.settings)
    .doc("google_client_id")
    .get();
  const v = snap.exists
    ? String((snap.data() as { value?: unknown }).value ?? "").trim()
    : "";
  return v ? v : null;
}
