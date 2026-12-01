// Environment bindings for the standalone Cloudflare deployment.
//
// On Cloudflare there is no process.env: every value arrives through the
// `env` object Cloudflare passes to each Pages Function / Worker. Secrets
// and variables are set in the Cloudflare dashboard (Pages project →
// Settings → Environment variables; Cron Worker → Settings → Variables
// and Secrets) — never in this repo. See README and .env.example.
//
//   FIREBASE_PROJECT_ID   — the PostBoard Firebase project id
//                           (postboard-e3752)
//   FIREBASE_CLIENT_EMAIL — the service account's client_email
//   FIREBASE_PRIVATE_KEY  — the service account's private_key (secret)
//   GOOGLE_CLIENT_ID      — public Google OAuth client ID (optional if
//                           the login-screen setup form is used instead)
//   SETUP_SECRET          — guards the one-time /api/setup call (secret)
//   CRON_SECRET           — guards /api/cron/publish-due; the Cron
//                           Worker sends it as a Bearer token (secret)
//   OPENAI_API_KEY        — optional, enables the AI Assistant
//   OPENAI_MODEL          — optional, defaults to gpt-4o-mini
//   MEDIA_BUCKET          — R2 bucket binding for media uploads
//                           (declared in wrangler.toml, not a variable)

/** The slice of the R2 bucket API this app uses (uploads + serving). */
export interface R2BucketLike {
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

export interface R2ObjectBodyLike {
  body: ReadableStream;
  httpMetadata?: { contentType?: string };
  size: number;
}

export interface PostBoardEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SETUP_SECRET?: string;
  CRON_SECRET?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  MEDIA_BUCKET?: R2BucketLike;
}
