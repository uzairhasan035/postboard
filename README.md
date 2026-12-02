# PostBoard — standalone Vercel edition

Post to multiple social accounts at once, Buffer-style: Home, Publish
(Week/Month calendar), Queue, Drafts, Sent, Channels with groups, Library,
Ideas, Templates, Community, Insights, Settings and Profile — with
Google-only sign-in and a 15-minute auto-publisher.

This is the standalone, deployable copy of PostBoard. It is the **same app**
as the Muse version (same screens, same data model, same rules), ported off
the Muse runtime onto **Vercel** — the Vite frontend as a Vercel site, the
API as Vercel serverless functions, media uploads in Vercel Blob — with
**Firebase Firestore** as the database, reached through the Firebase Admin
SDK. Firestore is the one Firebase service this copy uses: it runs on the
free Spark plan and needs **no billing account**. (Firebase Hosting, Cloud
Functions and Firebase Storage are *not* used — they require the Blaze
pay-as-you-go plan, which is why this copy runs on Vercel instead.) No
watermark or branding is added to the site.

| Piece | Muse version | This copy |
| --- | --- | --- |
| Hosting | Muse | **Vercel** (Vite build — build `npm run build`, output `dist`, see `vercel.json`) |
| API | Muse server actions | **Vercel serverless functions** in `api/` (`/api/actions`, `/api/setup`, `/api/cron/publish-due`) |
| Database | Muse-managed SQLite | **Firebase Firestore** via the Admin SDK (credentials from env vars only) |
| Media files | Muse blob storage | **Vercel Blob** (uploads); library videos are static files in `client/public/library/` |
| Sign-in | Google ID token, verified with Google | Identical — Google ID token, verified with Google |
| Auto-publisher | Muse schedule, every 15 min | A plain HTTPS endpoint pinged every 15 min by the **free cron-job.org** service — deliberately **no cron in `vercel.json`** (step 6) |
| Starting data | 2 groups, 3 channels, 6 library videos | Identical — loaded by the one-time setup, claimed by the owner on first Google sign-in |

## Deploy steps

### 1. Push this folder to GitHub

The repo is [github.com/uzairhasan035/postboard](https://github.com/uzairhasan035/postboard).
Push **the contents of this folder** as the repo root (this folder *is* the
project root — `package.json`, `vercel.json` and this README belong at the
top of the repo).

> The six library videos in `client/public/library/` are ~16–20 MB each
> (~102 MB total). GitHub accepts them (under the 100 MB per-file limit),
> but the first push is large. If a push is rejected for size, move that
> folder to Git LFS (`git lfs track "client/public/library/*.mp4"`) — the
> app doesn't care how the files got there.

### 2. The Vercel project (already created)

A Vercel project named **postboard** already exists, connected to the
GitHub repo, with all the environment variables from step 4 already set.
**Every push to `main` redeploys it automatically** — for the normal
"change something and ship it" flow, pushing is all you have to do.

If you ever have to recreate it: [vercel.com](https://vercel.com) → Add New
→ Project → import the `postboard` repo. The settings are all in
`vercel.json` (framework Vite, build command `npm run build`, output
directory `dist`); the functions in `api/` are picked up automatically.
Then add the environment variables (step 4) and a Blob store (step 3).

**Do not add a cron to `vercel.json`.** Vercel's Hobby plan rejects any
cron schedule more frequent than once a day, and a `*/15` entry makes the
whole deployment fail. The 15-minute publisher runs from cron-job.org
instead (step 6) — that is deliberate, not a missing piece.

### 3. Vercel Blob (media uploads)

Uploads (profile pictures, channel DPs, post media, library files) live in
Vercel Blob. In the Vercel project: **Storage → Create Database → Blob**
(or connect the existing store). Vercel then sets `BLOB_READ_WRITE_TOKEN`
on the project automatically — nothing to paste anywhere. The store works
whether it is configured public or private: uploads are stored private
and served to the browser through the `/api/media` proxy. The six library
videos are **not** in Blob: they are static files in
`client/public/library/`, served by Vercel with the site. Publishing reads
them too: a post whose media is a site path (`/library/…`) is fetched by
the server from the site's own public origin (`VERCEL_URL`, or `SITE_URL`
when set) and uploaded as bytes, exactly like a Blob upload.

### 4. Environment variables

The serverless functions read these from the Vercel project's environment
(Settings → Environment Variables). They are already set on the existing
project; this table is the record of what each one is. **Never commit real
values to this repo** (`.env.example` lists the same names with
placeholders only).

| Variable | Required | What it is |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Yes | `postboard-e3752` — the `project_id` from the service-account key (step 5) |
| `FIREBASE_CLIENT_EMAIL` | Yes | The `client_email` from the service-account key |
| `FIREBASE_PRIVATE_KEY` | Yes | The `private_key` from the service-account key — paste it exactly as it appears in the JSON (with its `\n` escapes or real line breaks; both work) |
| `BLOB_READ_WRITE_TOKEN` | Yes | Set automatically by Vercel when the Blob store is connected (step 3) |
| `GOOGLE_CLIENT_ID` | Yes* | Your Google OAuth client ID (`.apps.googleusercontent.com`) — step 5 |
| `SETUP_SECRET` | Once | Any long random string; used for the one-time setup call in step 7 |
| `CRON_SECRET` | Recommended | Any long random string; the cron-job.org job (step 6) sends it to protect the publisher endpoint |
| `OPENAI_API_KEY` | Optional | Enables the composer's AI Assistant using your own OpenAI account. Without it, the AI button shows an honest "not configured" message |
| `OPENAI_MODEL` | Optional | Defaults to `gpt-4o-mini` |

\* Instead of the variable, you can leave `GOOGLE_CLIENT_ID` unset and
paste the client ID into the setup form on the login screen after
deploying — the same one-time setup as the Muse version. The env var wins
when both are set.

### 5. Firebase (database only) + Google sign-in setup

PostBoard's Firebase project already exists: **`postboard-e3752`**, on the
free Spark plan, with Firestore already enabled. Do **NOT** reuse the
Expenify Firebase project — PostBoard has its own project, so the two apps
can never touch each other's data. Only Firestore is used, and only from
the server (the Vercel functions), authenticated as a service account —
no Firebase Hosting, no Cloud Functions, no Firebase Storage, and nothing
that needs the Blaze plan.

If the service-account key ever needs regenerating: Firebase console →
project **postboard-e3752** → Project settings → Service accounts →
**Generate new private key**. Firebase downloads a JSON key file — copy
`project_id`, `client_email` and `private_key` into the three
`FIREBASE_*` variables in step 4. **Never commit that JSON file to this
repo** (the `.gitignore` blocks the usual file names, but the rule is: the
key lives only in environment variables). You can delete the downloaded
file once the values are in. Firestore needs no table creation and no
security-rule changes: collections appear with their first document, and
no browser ever accesses the database directly.

Google sign-in needs your own Google OAuth client ID, with **this**
deployment's address authorised:

1. [console.cloud.google.com](https://console.cloud.google.com) → the
   **PostBoard** project (the one already created for PostBoard — do not
   reuse Expenify's).
2. **APIs & Services → Credentials → Create Credentials → OAuth client ID →
   Web application**.
3. Under **Authorized JavaScript origins**, add your Vercel address —
   origin only, e.g. `https://postboard.vercel.app` (and later your
   custom domain, if you add one). No redirect URI is needed. (The old
   Firebase Hosting address, `https://postboard-e3752.web.app`, can stay
   listed or be removed — that frontend has no backend anymore and is not
   used.)
4. Copy the client ID into the `GOOGLE_CLIENT_ID` environment variable
   (step 4) and redeploy, or paste it into the login screen's setup form
   after deploying.
5. If the consent screen is still in **Testing** mode, add
   `uzair.hasan035@gmail.com` as a test user (or publish the consent
   screen) so sign-in works.

The client ID is public, not a secret. Your Google password is never typed
into PostBoard — Google verifies you and PostBoard only receives the
verified result, exactly as in the Muse version.

### 6. The auto-publisher — cron-job.org (free external cron)

The publisher endpoint is a **plain HTTP endpoint on purpose**: there is
**no cron in `vercel.json`** (Vercel Hobby rejects crons more frequent
than daily — see step 2). Instead, the free external service
**cron-job.org** pings it every 15 minutes — the same job the Muse
version runs on its own 15-minute schedule. Each ping picks up every
queued/scheduled post whose time has arrived.

Set it up once:

1. Create a free account at [cron-job.org](https://cron-job.org) (no card
   needed).
2. **Create cronjob**: URL =
   `https://postboard.vercel.app/api/cron/publish-due?secret=YOUR_CRON_SECRET`
   (your real Vercel address, and the same `CRON_SECRET` value as the
   environment variable). The endpoint accepts the secret **as this query
   parameter and as a header** (`Authorization: Bearer …` or
   `x-cron-secret: …`) — the query parameter is there because
   cron-job.org's free tier cannot always send custom headers, so the
   URL above is all you need.
3. Schedule: **every 15 minutes**. Request method GET is fine (POST works
   too). Save and enable the job.

You can test it any time by opening that URL in a browser: with the right
secret you get `{"ok":true,"dispatched":0}` (or a higher number when posts
were due); with a wrong or missing secret you get `401`.

### 7. One-time database setup

After the first deploy, load your starting data (the 2 groups, 3 channels
and 6 library videos) into Firestore with one call:

```bash
curl -X POST https://postboard.vercel.app/api/setup \
  -H "x-setup-secret: YOUR_SETUP_SECRET"
```

(Use your real Vercel address.) You should get `{"ok":true,...}`.
Firestore needs no table creation — collections appear with their first
document, so this call is just the seed (`server/seed.ts`). The setup is
safe to re-run: it never duplicates rows or overwrites edits. You can
delete `SETUP_SECRET` afterwards.

Then open the site and **Sign in with Google** as
`uzair.hasan035@gmail.com` — the groups, channels and library attach to
that account on first sign-in, like the original. Any other Google account
gets its own empty PostBoard.

## Connecting social accounts (YouTube, Instagram, Facebook, Threads)

Connecting is a real OAuth sign-in on each platform — PostBoard never
asks for a platform password and never marks a channel Connected on a
guess. Each platform needs **one developer app that you create** (only
the account owner can), after which connecting is just signing in and
approving:

1. In PostBoard: **Channels → Connect a Channel → pick the platform.**
   The panel shows that platform's exact steps, the exact **return
   address (redirect URI)** to paste into the developer console —
   for this deployment it is
   `https://<your-vercel-address>/api/oauth/callback` — and the exact
   scopes PostBoard asks for.
2. Create the app in the platform's console (Google Cloud for YouTube —
   enable the *YouTube Data API v3* and create a Web OAuth client;
   Meta for Developers for Instagram / Facebook / Threads), paste the
   return address where the steps say, and copy the app's **Client ID**
   and **Client secret** into the same PostBoard panel. They are stored
   in Firestore on the server only; the secret is never sent back to
   the browser.
3. Tap **Connect with …** — the platform's own sign-in opens, you
   approve PostBoard, and the platform returns to
   `/api/oauth/callback`, which exchanges the code, reads the account's
   real name and picture, stores the access + refresh tokens
   server-side, and only then marks the channel **Connected**.
4. **Refresh Connection** re-checks the stored token against the
   platform (renewing it first when it is about to expire) and shows
   the result with a timestamp. **Disconnect** revokes the token where
   the platform supports it (Google, Facebook) and deletes the stored
   sign-in.

Platform notes that matter: Meta apps start in Development mode (only
app admins/developers/testers can sign in, and Page/Instagram/Threads
*posting* needs Meta App Review for the publish permissions — the
sign-in itself works before that); Instagram's login API needs a
Business or Creator account; YouTube uploads use the
`youtube.upload` scope, and until Google verifies your app its
sign-in screen shows an "unverified app" warning you can proceed
through for your own app.

## What is different from the Muse version — honestly

Everything you see is the same app, but three things behind the scenes
cannot be identical outside Muse, and this copy never pretends otherwise:

- **Actually posting to the platforms.** YouTube and Facebook posts
  publish directly from this copy once the channel is connected (see
  "Connecting social accounts" below): the video is uploaded with the
  stored YouTube token and the real watch URL is reported, and a
  Facebook post (text, photo or video) is published with the stored
  Page token and the real Facebook post URL is reported. For
  Instagram / Threads, connecting and Refresh work for real here, but
  their publishing APIs are not wired into this copy — a post to one
  settles as *failed* with that plain reason instead of a fake
  "published". In the Muse version, your own Muse agent does that
  posting through your connected accounts. Queueing, scheduling, Next
  Available slots and retries all work exactly as before.
- **Connect / Refresh Connection checks.** Identical to the Muse
  version: real OAuth sign-in for YouTube, Instagram, Facebook and
  Threads (below), Refresh re-checks the stored token against the
  platform and shows the result, Disconnect revokes and deletes it.
  LinkedIn, TikTok and X channels are added by name and stay
  Not connected in both copies until their sign-in is built.
- **AI Assistant** (caption drafts). Muse version uses Muse's built-in
  AI. Here it uses your own `OPENAI_API_KEY` if you set one; otherwise
  the button shows a "not configured" message.

One platform limit to know about: uploads travel through the API as
base64, and Vercel caps function request bodies (about 4.5 MB) —
profile pictures and ordinary clips are fine, but a very large video
upload can be refused before the app sees it. The six library videos are
static files and are not affected.

## Local development

```bash
npm install
npm run dev            # Vite dev server for the client only
npm run build          # production build into dist/
npm run typecheck      # client + server
```

To run the full stack locally (site + functions), use the Vercel CLI
(`npm i -g vercel`, then `vercel dev`) with a `.env.local` holding the
same variables as `.env.example`.

## Layout

- `client/` — the exact PostBoard UI from the Muse version (React + Vite)
- `vercel.json` — the Vercel site config (build `npm run build`, output `dist`, SPA rewrite). **No crons — on purpose** (see step 6)
- `api/actions.ts` — the one RPC endpoint the client calls
- `api/oauth/callback.ts` — the OAuth return address platforms redirect to after sign-in (code exchange happens server-side)
- `api/setup.ts` — the one-time, secret-guarded seed endpoint
- `api/cron/publish-due.ts` — the publisher endpoint cron-job.org pings every 15 minutes (secret via header or `?secret=`)
- `server/` — the ported actions, Firestore database layer (`db.ts`, Admin SDK), data model (`schema.ts`), starting data (`seed.ts`), Vercel Blob uploads (`storage.ts`), the OAuth engine (`oauth.ts` — developer-app credentials, handshakes, token store/refresh/revoke) and publisher (direct YouTube uploads for connected channels)
- `client/public/library/` — the six What Happens When videos
