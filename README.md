# PostBoard — standalone Firebase edition

Post to multiple social accounts at once, Buffer-style: Home, Publish
(Week/Month calendar), Queue, Drafts, Sent, Channels with groups, Library,
Ideas, Templates, Community, Insights, Settings and Profile — with
Google-only sign-in and a 15-minute auto-publisher.

This is the standalone, deployable copy of PostBoard. It is the **same app**
as the Muse version (same screens, same data model, same rules), ported off
the Muse runtime onto **Firebase** — Hosting for the site, Cloud Functions
for the API, Firestore for the database and Firebase Storage for uploads —
on the **free Spark plan: no Blaze upgrade, no payment method, and no
watermark or branding on the site**.

| Piece | Muse version | This copy |
| --- | --- | --- |
| Hosting | Muse | **Firebase Hosting** (Vite build, `firebase.json`, public `dist`) |
| API | Muse server actions | **Firebase Cloud Functions** — 1st-generation HTTPS functions in `functions/` (`/api/actions`, `/api/setup`, `/api/cron/publish-due`, `/media/…`), reached through Hosting rewrites |
| Database | Muse-managed SQLite | **Firebase Firestore** via the Admin SDK (credentials from env vars / secrets only) |
| Media files | Muse blob storage | **Firebase Storage** (uploads, served under `/media/…`); library videos are static files in `client/public/library/` |
| Sign-in | Google ID token, verified with Google | Identical — Google ID token, verified with Google |
| Auto-publisher | Muse schedule, every 15 min | A plain HTTPS endpoint pinged every 15 min by the **free cron-job.org** service — **not** Cloud Scheduler, so nothing needs Blaze (step 7) |
| Starting data | 2 groups, 3 channels, 6 library videos | Identical — loaded by the one-time setup, claimed by the owner on first Google sign-in |

Everything lives in the one Firebase project that already exists for
PostBoard — **`postboard-e3752`** — so hosting, functions, database and
storage are all in one place. The functions are 1st-generation HTTPS
functions, the kind the free Spark plan carries; there is no Cloud
Scheduler job and no cron inside Firebase at all.

## Deploy steps

### 1. Push this folder to GitHub

The repo is [github.com/uzairhasan035/postboard](https://github.com/uzairhasan035/postboard).
Push **the contents of this folder** as the repo root (this folder *is* the
project root — `package.json`, `firebase.json` and this README belong at the
top of the repo).

> The six library videos in `client/public/library/` are ~16–20 MB each
> (~102 MB total). GitHub accepts them (under the 100 MB per-file limit),
> but the first push is large. If a push is rejected for size, move that
> folder to Git LFS (`git lfs track "client/public/library/*.mp4"`) — the
> app doesn't care how the files got there.

Once the repo secrets from step 5 exist, every push to `main` deploys
Hosting + Functions automatically via the GitHub Actions workflow in
`.github/workflows/firebase-deploy.yml` (step 5). Steps 2–4 and 6–8 are
one-time setup.

### 2. Firebase — enable Hosting and Storage (project already created)

PostBoard's Firebase project already exists: **`postboard-e3752`**, on the
free Spark plan, with Firestore already enabled. Do **NOT** reuse the
Expenify Firebase project — PostBoard has its own project, so the two apps
can never touch each other's data.

In the [Firebase console](https://console.firebase.google.com) → project
**postboard-e3752**:

1. **Hosting**: Build → Hosting → Get started. This just enables Hosting
   for the project (the site itself is deployed from GitHub in step 5, or
   manually with `firebase deploy`).
2. **Storage**: Build → Storage → Get started → start in **production
   mode**. This creates the default bucket the uploads use, on the Spark
   plan's free quota. Note the bucket name shown at the top of the Storage
   tab — it is either `postboard-e3752.appspot.com` or
   `postboard-e3752.firebasestorage.app`; if it is the second one, you
   will set `FIREBASE_STORAGE_BUCKET` to it in step 5.
3. **Service-account key** (for the Functions' database/storage access):
   Project settings → Service accounts → **Generate new private key**.
   Firebase downloads a JSON key file. In step 5 you copy three values out
   of it — `project_id`, `client_email` and `private_key` — into the repo
   secrets, and the whole JSON becomes one more secret
   (`FIREBASE_SERVICE_ACCOUNT`, used only so GitHub Actions can deploy).
   **Never commit that JSON file to this repo** (the `.gitignore` blocks
   the usual file names, but the rule is: the key lives only in secrets).
   You can delete the downloaded file once the values are in.

Firestore needs no table creation and no security-rule changes: this app
only ever talks to Firestore and Storage from the server (the Cloud
Functions), authenticated as the service account, which bypasses security
rules. The repo ships deny-all `firestore.rules` / `storage.rules` that
match that — no browser ever accesses the database or the bucket directly.

### 3. The site (Firebase Hosting)

`firebase.json` already describes the whole deployment:

- Hosting serves the Vite build from **`dist`** (build command
  **`npm run build`**).
- Rewrites send `/api/actions`, `/api/setup` and `/api/cron/publish-due`
  to the Cloud Functions of the same names, `/media/**` to the media
  function, and everything else to `index.html` (the app is a single
  page). The six library videos are static files and are served by
  Hosting directly.
- The functions live in `functions/` (codebase `postboard-api`, Node 20).

Your live link will be **`https://postboard-e3752.web.app`** (Firebase
also gives you `https://postboard-e3752.firebaseapp.com`) — free, and
with no Firebase watermark or badge on the site.

### 4. Google sign-in setup

Google sign-in needs your own Google OAuth client ID, with **this**
deployment's address authorised:

1. [console.cloud.google.com](https://console.cloud.google.com) → the
   **PostBoard** project (the one already created for PostBoard — do not
   reuse Expenify's).
2. **APIs & Services → Credentials → Create Credentials → OAuth client ID →
   Web application**.
3. Under **Authorized JavaScript origins**, add your Firebase Hosting
   addresses — origin only: `https://postboard-e3752.web.app` and
   `https://postboard-e3752.firebaseapp.com` (and later your custom
   domain, if you add one). No redirect URI is needed.
4. Copy the client ID into the `GOOGLE_CLIENT_ID` repo secret (step 5)
   and redeploy, or paste it into the login screen's setup form after
   deploying.
5. If the consent screen is still in **Testing** mode, add
   `uzair.hasan035@gmail.com` as a test user (or publish the consent
   screen) so sign-in works.

The client ID is public, not a secret. Your Google password is never typed
into PostBoard — Google verifies you and PostBoard only receives the
verified result, exactly as in the Muse version.

### 5. Environment variables, secrets, and the GitHub Actions deploy

The Cloud Functions read their configuration from environment variables.
On GitHub they come from **repo secrets**: repo → **Settings → Secrets and
variables → Actions → New repository secret**. Add these:

| Secret | Required | What it is |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | Yes | The **whole** service-account JSON key from step 2, pasted as one secret. Used only by the deploy workflow to authenticate the Firebase CLI |
| `FIREBASE_PROJECT_ID` | Yes | `postboard-e3752` — the `project_id` from the service-account key |
| `FIREBASE_CLIENT_EMAIL` | Yes | The `client_email` from the service-account key |
| `FIREBASE_PRIVATE_KEY` | Yes | The `private_key` from the service-account key — paste it exactly as it appears in the JSON (with its `\n` escapes or real line breaks; both work) |
| `GOOGLE_CLIENT_ID` | Yes* | Your Google OAuth client ID (`.apps.googleusercontent.com`) — step 4 |
| `SETUP_SECRET` | Once | Any long random string; used for the one-time setup call in step 6 |
| `CRON_SECRET` | Recommended | Any long random string; the cron-job.org job (step 7) sends it to protect the publisher endpoint |
| `FIREBASE_STORAGE_BUCKET` | If needed | Only when the bucket name from step 2 is not `postboard-e3752.appspot.com` — then set it to the exact name shown in the Storage tab |
| `OPENAI_API_KEY` | Optional | Enables the composer's AI Assistant using your own OpenAI account. Without it, the AI button shows an honest "not configured" message |
| `OPENAI_MODEL` | Optional | Defaults to `gpt-4o-mini` |

\* Instead of the secret, you can leave `GOOGLE_CLIENT_ID` unset and paste
the client ID into the setup form on the login screen after deploying —
the same one-time setup as the Muse version. The env var wins when both
are set.

**How the deploy works**: `.github/workflows/firebase-deploy.yml` runs on
every push to `main`. It builds the site (`npm ci` + `npm run build`),
writes the Functions' environment into `functions/.env.postboard-e3752`
from the secrets above (that file is git-ignored and never committed),
authenticates with `FIREBASE_SERVICE_ACCOUNT`, and runs
`firebase deploy --only hosting,functions,firestore:rules,storage`.

One permission note: the deploy uses the service account from step 2. If a
deploy fails with a permissions error, open
[console.cloud.google.com](https://console.cloud.google.com) → project
PostBoard → IAM and grant that service account the **Firebase Hosting
Admin** and **Cloud Functions Admin** roles (plus **Service Account User**),
then re-run the workflow.

**Manual deploy instead of Actions** (same result): install the Firebase
CLI (`npm install --global firebase-tools`), run `firebase login`, copy
`functions/.env.example` to `functions/.env.postboard-e3752` and fill in
the same values as the table, then from the repo root:

```bash
npm install
npm run build
npm run deploy
```

### 6. One-time database setup

After the first deploy, load your starting data (the 2 groups, 3 channels
and 6 library videos) into Firestore with one call:

```bash
curl -X POST https://postboard-e3752.web.app/api/setup \
  -H "x-setup-secret: YOUR_SETUP_SECRET"
```

(Use your real Hosting address.) You should get `{"ok":true,...}`.
Firestore needs no table creation — collections appear with their first
document, so this call is just the seed
(`functions/src/server/seed.ts`). The setup is safe to re-run: it never
duplicates rows or overwrites edits. You can delete `SETUP_SECRET`
afterwards.

Then open the site and **Sign in with Google** as
`uzair.hasan035@gmail.com` — the groups, channels and library attach to
that account on first sign-in, like the original. Any other Google account
gets its own empty PostBoard.

### 7. The auto-publisher — cron-job.org (free external cron)

The publisher endpoint is a **plain HTTP endpoint on purpose**: it is
**not** a Cloud Scheduler job (Cloud Scheduler needs the Blaze plan) and
not any platform's built-in cron. Instead, the free external service
**cron-job.org** pings it every 15 minutes — the same job the Muse
version runs on its own 15-minute schedule. Each ping picks up every
queued/scheduled post whose time has arrived.

Set it up once:

1. Create a free account at [cron-job.org](https://cron-job.org) (no card
   needed).
2. **Create cronjob**: URL =
   `https://postboard-e3752.web.app/api/cron/publish-due?secret=YOUR_CRON_SECRET`
   (your real Hosting address, and the same `CRON_SECRET` value as the
   repo secret). The endpoint accepts the secret **as this query
   parameter and as a header** (`Authorization: Bearer …` or
   `x-cron-secret: …`) — the query parameter is there because
   cron-job.org's free tier cannot always send custom headers, so the
   URL above is all you need.
3. Schedule: **every 15 minutes**. Request method GET is fine (POST works
   too). Save and enable the job.

You can test it any time by opening that URL in a browser: with the right
secret you get `{"ok":true,"dispatched":0}` (or a higher number when posts
were due); with a wrong or missing secret you get `401`.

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
base64, and Cloud Functions cap request sizes — profile pictures and
ordinary clips are fine, but a very large video upload can be refused
before the app sees it. The six library videos are static files and are
not affected.

## Local development

```bash
npm install
npm run dev            # Vite dev server for the client only
npm run build          # production build into dist/
npm run typecheck      # client + functions
```

To run the full stack locally (Hosting + Functions + Firestore/Storage
emulators), put your env values in `functions/.env.postboard-e3752`
(same names as `.env.example`; it is git-ignored), build first, then:

```bash
npm run build
firebase emulators:start
```

## Layout

- `client/` — the exact PostBoard UI from the Muse version (React + Vite)
- `firebase.json` — Hosting (`dist`, API rewrites), Functions, and rules config
- `functions/src/index.ts` — the four HTTPS functions: `actions` (the one RPC endpoint the client calls), `setup` (one-time seed), `publishDue` (the endpoint cron-job.org pings), `media` (serves Storage uploads under `/media/…`)
- `functions/src/server/` — the ported actions, Firestore database layer (`db.ts`, Admin SDK), data model (`schema.ts`), starting data (`seed.ts`), Firebase Storage (`storage.ts`) and publisher
- `functions/.env.example` — the Functions environment checklist (placeholders only)
- `.github/workflows/firebase-deploy.yml` — deploys Hosting + Functions on push to `main`
- `firestore.rules` / `storage.rules` — deny-all client rules (the app only ever accesses them from the Functions, as the service account)
- `client/public/library/` — the six What Happens When videos
