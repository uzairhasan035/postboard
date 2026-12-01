// Environment configuration for the standalone Firebase deployment.
//
// On Firebase there is no bindings object like Cloudflare's: every value
// arrives through `process.env` inside the Cloud Functions runtime.
// Values are supplied two ways (see README and .env.example):
//   - locally / manual deploys: a `functions/.env.postboard-e3752` file
//     (git-ignored, never committed) that the Firebase CLI loads when
//     deploying, or
//   - GitHub Actions deploys: the workflow writes that same file from
//     repository secrets before running `firebase deploy`.
// Secrets are never in this repo and never hard-coded.
//
//   FIREBASE_PROJECT_ID    — the PostBoard Firebase project id
//                            (postboard-e3752)
//   FIREBASE_CLIENT_EMAIL  — the service account's client_email
//   FIREBASE_PRIVATE_KEY   — the service account's private_key (secret)
//   FIREBASE_STORAGE_BUCKET — optional; the Storage bucket name if it is
//                            not "<project>.appspot.com" (newer projects
//                            use "<project>.firebasestorage.app" — the
//                            name is shown at the top of the Firebase
//                            console's Storage tab)
//   GOOGLE_CLIENT_ID       — public Google OAuth client ID (optional if
//                            the login-screen setup form is used instead)
//   SETUP_SECRET           — guards the one-time /api/setup call (secret)
//   CRON_SECRET            — guards /api/cron/publish-due; cron-job.org
//                            sends it as a header or ?secret= (secret)
//   OPENAI_API_KEY         — optional, enables the AI Assistant
//   OPENAI_MODEL           — optional, defaults to gpt-4o-mini

export interface PostBoardEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_STORAGE_BUCKET?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SETUP_SECRET?: string;
  CRON_SECRET?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
}

/** Builds the env object from the Functions runtime's process.env. */
export function envFromProcess(): PostBoardEnv {
  const e = process.env;
  return {
    FIREBASE_PROJECT_ID: e.FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL: e.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: e.FIREBASE_PRIVATE_KEY,
    FIREBASE_STORAGE_BUCKET: e.FIREBASE_STORAGE_BUCKET,
    GOOGLE_CLIENT_ID: e.GOOGLE_CLIENT_ID,
    VITE_GOOGLE_CLIENT_ID: e.VITE_GOOGLE_CLIENT_ID,
    SETUP_SECRET: e.SETUP_SECRET,
    CRON_SECRET: e.CRON_SECRET,
    OPENAI_API_KEY: e.OPENAI_API_KEY,
    OPENAI_MODEL: e.OPENAI_MODEL,
  };
}
