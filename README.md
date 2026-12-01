# PostBoard — standalone Cloudflare edition

Post to multiple social accounts at once, Buffer-style: Home, Publish
(Week/Month calendar), Queue, Drafts, Sent, Channels with groups, Library,
Ideas, Templates, Community, Insights, Settings and Profile — with
Google-only sign-in and a 15-minute auto-publisher.

This is the standalone, deployable copy of PostBoard. It is the **same app**
as the Muse version (same screens, same data model, same rules), ported off
the Muse runtime onto **Cloudflare Pages + Workers** — free, with no
watermark or branding on the site:

| Piece | Muse version | This copy |
| --- | --- | --- |
| Hosting | Muse | **Cloudflare Pages** (Vite build, output `dist`) |
| API | Muse server actions | **Cloudflare Workers** — Pages Functions in `functions/` (`/api/actions`, `/api/setup`, `/api/cron/publish-due`, `/media/…`) |
| Database | Muse-managed SQLite | **Firebase Firestore** over its REST API (credentials from env vars/secrets only) |
| Media files | Muse blob storage | **Cloudflare R2** (uploads, served under `/media/…`); library videos are static files in `client/public/library/` |
| Sign-in | Google ID token, verified with Google | Identical — Google ID token, verified with Google |
| Auto-publisher | Muse schedule, every 15 min | **Cloudflare Workers Cron Trigger**, every 15 min (`*/15 * * * *`) — free, see `cron-publisher/` |
| Starting data | 2 groups, 3 channels, 6 library videos | Identical — loaded by the one-time setup, claimed by the owner on first Google sign-in |

Why Firestore runs over REST here: the Firebase Admin SDK talks to
Firestore over gRPC with Node libraries, which cannot run in the
Cloudflare Workers runtime. `server/db.ts` therefore speaks to the
Firestore REST API with plain `fetch` + WebCrypto, signing in with the
same service-account credentials (a short-lived JWT signed with
`FIREBASE_PRIVATE_KEY`, exchanged with Google for an access token). Same
database, same collections, same documents — only the transport changed.

## Deploy steps

### 1. Push this folder to GitHub

The repo is [github.com/uzairhasan035/postboard](https://github.com/uzairhasan035/postboard).
Push **the contents of this folder** as the repo root (this folder *is* the
project root — `package.json`, `wrangler.toml` and this README belong at the
top of the repo).

> The six library videos in `client/public/library/` are ~16–20 MB each
> (~102 MB total). GitHub accepts them (under the 100 MB per-file limit),
> but the first push is large. If a push is rejected for size, move that
> folder to Git LFS (`git lfs track "client/public/library/*.mp4"`) — the
> app doesn't care how the files got there.

### 2. Firebase — the database (already created)

PostBoard's Firebase project already exists: **`postboard-e3752`**, with
Firestore enabled. Do **NOT** reuse the Expenify Firebase project —
PostBoard has its own project and its own database, so the two apps can
never touch each other's data.

All that is needed from Firebase is a service-account key for the Workers:

1. Open the [Firebase console](https://console.firebase.google.com) →
   project **postboard-e3752** → **Project settings → Service accounts →
   Generate new private key**. Firebase downloads a JSON key file.
2. In step 4 you copy three values out of it — `project_id`,
   `client_email` and `private_key` — into Cloudflare as environment
   variables/secrets. **Never commit that JSON file to this repo** (the
   `.gitignore` blocks the usual file names, but the rule is: the key
   lives only in Cloudflare's environment variables/secrets). You can
   delete the downloaded file once the values are in Cloudflare.

Firestore needs no table creation and no security-rule changes: this app
only ever talks to Firestore from the server (the Workers), authenticated
as the service account, which bypasses security rules.

### 3. Create the R2 bucket for uploads

Uploads (profile pictures, channel DPs, post media, library files) live in
Cloudflare R2 — its free tier is more than enough for this app.

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **R2 Object
   Storage → Create bucket**.
2. Name it exactly **`postboard-media`** (the name `wrangler.toml` binds
   as `MEDIA_BUCKET`). No public access / custom domain is needed — the
   site serves the files itself under `/media/…`.

### 4. Create the Cloudflare Pages project

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers &
   Pages → Create → Pages → Connect to Git** → import the `postboard`
   GitHub repo.
2. Build settings: build command **`npm run build`**, build output
   directory **`dist`** (also recorded in `wrangler.toml`, which carries
   the R2 binding from step 3).
3. Before the first deploy finishes, add the **environment variables and
   secrets** from step 5 (Pages project → **Settings → Environment
   variables**, Production). Variables marked secret should be added as
   encrypted secrets.
4. Deploy. You get a live link like `https://postboard.pages.dev` —
   free, and with no Cloudflare watermark or badge on the site.

### 5. Environment variables and secrets

Set these on the **Pages project** (see `.env.example` for the same list):

| Variable | Required | What it is |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Yes | `postboard-e3752` — the `project_id` from the service-account key (step 2) |
| `FIREBASE_CLIENT_EMAIL` | Yes | The `client_email` from the service-account key |
| `FIREBASE_PRIVATE_KEY` | Yes (secret) | The `private_key` from the service-account key — paste it exactly as it appears in the JSON (with its `\n` escapes or real line breaks; both work). This is a secret: it goes only here, never in the repo |
| `GOOGLE_CLIENT_ID` | Yes* | Your Google OAuth client ID (`.apps.googleusercontent.com`) — step 6 |
| `SETUP_SECRET` | Once (secret) | Any long random string; used for the one-time setup call in step 7 |
| `CRON_SECRET` | Recommended (secret) | Any long random string; the Cron Worker (step 8) sends it to protect the publisher endpoint. Must match the Cron Worker's secret exactly |
| `OPENAI_API_KEY` | Optional | Enables the composer's AI Assistant using your own OpenAI account. Without it, the AI button shows an honest "not configured" message |
| `OPENAI_MODEL` | Optional | Defaults to `gpt-4o-mini` |

\* Instead of the env var, you can leave `GOOGLE_CLIENT_ID` unset and paste
the client ID into the setup form on the login screen after deploying —
the same one-time setup as the Muse version. The env var wins when both
are set.

### 6. Google sign-in setup

Google sign-in needs your own Google OAuth client ID, with **this**
deployment's address authorised:

1. [console.cloud.google.com](https://console.cloud.google.com) → the
   **PostBoard** project (the one already created for PostBoard — do not
   reuse Expenify's).
2. **APIs & Services → Credentials → Create Credentials → OAuth client ID →
   Web application**.
3. Under **Authorized JavaScript origins**, add your Cloudflare Pages
   address — origin only, e.g. `https://postboard.pages.dev` (and later
   your custom domain, if you add one). No redirect URI is needed.
4. Copy the client ID into `GOOGLE_CLIENT_ID` (step 5) and redeploy, or
   paste it into the login screen's setup form.
5. If the consent screen is still in **Testing** mode, add
   `uzair.hasan035@gmail.com` as a test user (or publish the consent
   screen) so sign-in works.

The client ID is public, not a secret. Your Google password is never typed
into PostBoard — Google verifies you and PostBoard only receives the
verified result, exactly as in the Muse version.

### 7. One-time database setup

After the first deploy, load your starting data (the 2 groups, 3 channels
and 6 library videos) into Firestore with one call:

```bash
curl -X POST https://postboard.pages.dev/api/setup \
  -H "x-setup-secret: YOUR_SETUP_SECRET"
```

(Use your real Pages address.) You should get `{"ok":true,...}`. Firestore
needs no table creation — collections appear with their first document, so
this call is just the seed (`server/seed.ts`). The setup is safe to re-run:
it never duplicates rows or overwrites edits. You can delete `SETUP_SECRET`
afterwards.

Then open the site and **Sign in with Google** as
`uzair.hasan035@gmail.com` — the groups, channels and library attach to
that account on first sign-in, like the original. Any other Google account
gets its own empty PostBoard.

### 8. The auto-publisher — Cron Trigger Worker

The publisher is a separate, tiny Cloudflare Worker in `cron-publisher/`
whose **Cron Trigger runs every 15 minutes** (`*/15 * * * *`, in its
`wrangler.toml`). Cron Triggers are **free** on Cloudflare's free plan —
this is not a daily cron and no paid plan is involved. Each tick it POSTs
to the Pages site's `/api/cron/publish-due`, which picks up every
queued/scheduled post whose time has arrived — the same job the Muse
version runs.

Deploy it once (from the repo root, with Wrangler — `npm install` first):

```bash
npx wrangler login
npm run cron:deploy
npx wrangler secret put CRON_SECRET --config cron-publisher/wrangler.toml
# paste the SAME value as the Pages project's CRON_SECRET
```

Then check `cron-publisher/wrangler.toml`: `POSTBOARD_URL` must be your
real Pages address (the file ships with the expected
`https://postboard.pages.dev`; update and re-run `npm run cron:deploy` if
yours differs, or set it in the dashboard under the Worker → Settings →
Variables). You can confirm the trigger under **Workers & Pages →
postboard-publisher → Triggers — Cron Triggers: `*/15 * * * *`**.

(Prefer clicking to commands? In the dashboard: **Workers & Pages →
Create Worker**, name it `postboard-publisher`, then replace its code
with `cron-publisher/src/index.ts`, add the Cron Trigger
`*/15 * * * *` under Triggers, and set `POSTBOARD_URL` + the
`CRON_SECRET` secret under Settings.)

## What is different from the Muse version — honestly

Everything you see is the same app, but three things behind the scenes
cannot be identical outside Muse, and this copy never pretends otherwise:

- **Actually posting to the platforms.** In the Muse version, your own
  Muse agent — which holds your connected Facebook/Instagram/Threads
  accounts and your signed-in browser — does the posting and reports the
  real result. This standalone copy holds **no platform logins**, so when
  a post's time arrives the auto-publisher picks it up on schedule and
  settles each channel as *failed* with the plain reason "no connected
  publishing agent", instead of inventing a fake "published". Queueing,
  scheduling, Next Available slots and retries all work exactly as before.
- **Connect / Refresh Connection checks.** Same reason: the check runs
  through the Muse agent in the Muse version. Here, Connect records
  honestly that the standalone copy can't verify platform accounts, and
  the channel stays Not connected.
- **AI Assistant** (caption drafts). Muse version uses Muse's built-in
  AI. Here it uses your own `OPENAI_API_KEY` if you set one; otherwise
  the button shows a "not configured" message.

One platform limit to know about: uploads travel through the API as
base64, and Cloudflare's free plan caps request sizes (100 MB at the
network edge, with stricter CPU limits on Workers) — profile pictures
and ordinary clips are fine, but a very large video upload can be
refused by Cloudflare before the app sees it. The six library videos are
static files and are not affected.

## Local development

```bash
npm install
npm run dev            # Vite dev server for the client only
npm run build          # production build into dist/
npm run typecheck
```

To run the full stack locally (Pages Functions + R2), build first, put
your env values in a `.dev.vars` file (same names as `.env.example`;
it is git-ignored), then:

```bash
npm run build
npx wrangler pages dev dist   # site + API + a local R2 bucket
```

## Layout

- `client/` — the exact PostBoard UI from the Muse version (React + Vite)
- `functions/api/actions.ts` — the one RPC endpoint the client calls (Pages Function / Worker)
- `functions/api/cron/publish-due.ts` — the publisher endpoint the Cron Worker calls
- `functions/api/setup.ts` — one-time database setup endpoint (loads the seed)
- `functions/media/` — serves R2 uploads under `/media/…`
- `cron-publisher/` — the tiny Cron Trigger Worker (`*/15 * * * *`) that calls the publisher endpoint
- `server/` — the ported actions, Firestore REST database layer (`db.ts`),
  data model (`schema.ts`), starting data (`seed.ts`), R2 storage
  (`storage.ts`) and publisher
- `wrangler.toml` — the Pages project config (output `dist`, R2 binding)
- `client/public/library/` — the six What Happens When videos
