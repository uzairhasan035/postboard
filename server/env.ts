// Environment configuration for the standalone deployment.
//
// GOOGLE_CLIENT_ID (or VITE_GOOGLE_CLIENT_ID) is the public OAuth client ID
// for Sign in with Google — the same one-time Google Cloud setup as the
// Muse version, with this deployment's own address added under Authorized
// JavaScript origins. When the env var is set it wins; otherwise the value
// saved from the login screen's setup form (settings table) is used, so
// both setup paths from the original keep working.
import { eq } from "drizzle-orm";
import type { Db } from "./db";
import * as schema from "./schema";

export async function getGoogleClientId(db: Db): Promise<string | null> {
  const fromEnv = (
    process.env.GOOGLE_CLIENT_ID ??
    process.env.VITE_GOOGLE_CLIENT_ID ??
    ""
  ).trim();
  if (fromEnv) return fromEnv;
  const rows = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "google_client_id"))
    .limit(1);
  const v = rows[0]?.value?.trim();
  return v ? v : null;
}
