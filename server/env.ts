// Environment configuration for the standalone Cloudflare deployment.
//
// GOOGLE_CLIENT_ID (or VITE_GOOGLE_CLIENT_ID) is the public OAuth client ID
// for Sign in with Google — the same one-time Google Cloud setup as the
// Muse version, with this deployment's own address added under Authorized
// JavaScript origins. On Cloudflare the value arrives through the Worker's
// `env` bindings (Pages project → Settings → Environment variables). When
// the env var is set it wins; otherwise the value saved from the login
// screen's setup form (settings collection) is used, so both setup paths
// from the original keep working.
import type { PostBoardEnv } from "./cf-env";
import type { Db } from "./db";
import { COLLECTIONS } from "./schema";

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
