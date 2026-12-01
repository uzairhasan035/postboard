# PostBoard — standalone Vercel edition

Post to multiple social accounts at once, Buffer-style: Home, Publish
(Week/Month calendar), Queue, Drafts, Sent, Channels with groups, Library,
Ideas, Templates, Community, Insights, Settings and Profile — with
Google-only sign-in and a 15-minute auto-publisher.

This is the standalone, deployable copy of PostBoard. It is the **same app**
as the Muse version (same screens, same data model, same rules), ported off
the Muse runtime:

| Piece | Muse version | This copy |
| --- | --- | --- |
| Database | Muse-managed SQLite | **Firebase Firestore** via the Firebase Admin SDK (credentials from env vars) |
| Media files | Muse blob storage | **Vercel Blob** (uploads); library videos are static files in `client/public/library/` |
| Sign-in | Google ID token, verified with Google | Identical — Google ID token, verified with Google |
| Auto-publisher | Muse schedule, every 15 min | **Vercel Cron**, every 15 min (`vercel.json`) |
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

### 2. Create the Firebase project and Firestore database

1. Go to the [Firebase console](https://console.firebase.google.com) and
   create a **new project named `PostBoard`**. Do **NOT** reuse the
   Expenify Firebase project — PostBoard gets its own project and its own
   database, so the two apps can never touch each other's data. (If the
   PostBoard Google Cloud project from the sign-in setup below already
   exists, you can add Firebase to that same PostBoard project instead —
   just never Expenify's.)
2. In the new project, open **Build → Firestore Database → Create
   database** and create the database (production mode is fine — this app
   only ever talks to Firestore from the server, through the Admin SDK,
   which bypasses security rules).
3. Open **Project settings → Service accounts → Generate new private
   key**. Firebase downloads a JSON key file for the server. In the next
   step you copy three values out of it — `project_id`, `client_email`
   and `private_key`. **Never commit that JSON file to this repo** (the
   `.gitignore` blocks the usual file names, but the rule is: the key
   lives only in Vercel's environment variables). You can delete the
   downloaded file once the values are in Vercel.

### 3. Create the Vercel project

1. [vercel.com](https://vercel.com) → **Add New → Project** → import the
   `postboard` GitHub repo.
2. Framework preset: **Vite** (picked up from `vercel.json` automatically —
   build `npm run build`, output `dist`).
3. Before deploying, add the **Environment Variables** below.
4. Deploy. You get a live link like `https://postboard.vercel.app`.

### 4. Environment variables

Set these in **Vercel → Project → Settings → Environment Variables**
(see `.env.example` for the same list):

| Variable | Required | What it is |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Yes | The `project_id` from the service-account key (step 2) |
| `FIREBASE_CLIENT_EMAIL` | Yes | The `client_email` from the service-account key |
| `FIREBASE_PRIVATE_KEY` | Yes | The `private_key` from the service-account key — paste it exactly as it appears in the JSON (with its `\n` escapes or real line breaks; both work). This is a secret: it goes only here, never in the repo |
| `GOOGLE_CLIENT_ID` | Yes* | Your Google OAuth client ID (`.apps.googleusercontent.com`) — step 5 |
| `SETUP_SECRET` | Once | Any long random string; used for the one-time setup call in step 6 |
| `CRON_SECRET` | Recommended | Any long random string; Vercel Cron sends it automatically to protect the publisher endpoint |
| `BLOB_READ_WRITE_TOKEN` | For uploads | Filled in automatically when you create a Blob store (Vercel → Storage → Blob) and connect it to the project. Needed for profile pictures, channel DPs, post media uploads and Library attach |
| `OPENAI_API_KEY` | Optional | Enables the composer's AI Assistant using your own OpenAI account. Without it, the AI button shows an honest "not configured" message |
| `OPENAI_MODEL` | Optional | Defaults to `gpt-4o-mini` |

\* Instead of the env var, you can leave `GOOGLE_CLIENT_ID` unset and paste
the client ID into the setup form on the login screen after deploying —
the same one-time setup as the Muse version. The env var wins when both
are set.

### 5. Google sign-in setup

Google sign-in needs your own Google OAuth client ID, with **this**
deployment's address authorised:

1. [console.cloud.google.com](https://console.cloud.google.com) → the
   **PostBoard** project (the one already created for PostBoard — do not
   reuse Expenify's).
2. **APIs & Services → Credentials → Create Credentials → OAuth client ID →
   Web application**.
3. Under **Authorized JavaScript origins**, add your Vercel address —
   origin only, e.g. `https://postboard.vercel.app` (and later your custom
   domain, if you add one). No redirect URI is needed.
4. Copy the client ID into `GOOGLE_CLIENT_ID` (step 4) and redeploy, or
   paste it into the login screen's setup form.
5. If the consent screen is still in **Testing** mode, add
   `uzair.hasan035@gmail.com` as a test user (or publish the consent
   screen) so sign-in works.

The client ID is public, not a secret. Your Google password is never typed
into PostBoard — Google verifies you and PostBoard only receives the
verified result, exactly as in the Muse version.

### 6. One-time database setup

After the first deploy, load your starting data (the 2 groups, 3 channels
and 6 library videos) into Firestore with one call:

```bash
curl -X POST https://postboard.vercel.app/api/setup \
  -H "x-setup-secret: YOUR_SETUP_SECRET"
```

You should get `{"ok":true,...}`. Firestore needs no table creation —
collections appear with their first document, so this call is just the
seed (`server/seed.ts`). The setup is safe to re-run: it never duplicates
rows or overwrites edits. You can delete `SETUP_SECRET` afterwards.

Then open the site and **Sign in with Google** as
`uzair.hasan035@gmail.com` — the groups, channels and library attach to
that account on first sign-in, like the original. Any other Google account
gets its own empty PostBoard.

### 7. The auto-publisher

`vercel.json` registers a Vercel Cron job that calls
`/api/cron/publish-due` every 15 minutes (`*/15 * * * *`). It picks up
every queued/scheduled post whose time has arrived — the same job the Muse
version runs. Check it under **Vercel → Project → Cron Jobs**. Note:
Vercel's free (Hobby) plan may run cron jobs less often than every
15 minutes; on Hobby the publisher still runs, just on the plan's cron
schedule.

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

## Local development

```bash
npm install
cp .env.example .env   # fill in the FIREBASE_* values etc.
npm run dev            # Vite dev server for the client
npm run typecheck
npm run build
```

The API functions under `api/` run on Vercel; for local API testing use
`vercel dev` (Vercel CLI) instead of `npm run dev`.

## Layout

- `client/` — the exact PostBoard UI from the Muse version (React + Vite)
- `api/actions.ts` — the one RPC endpoint the client calls
- `api/cron/publish-due.ts` — the 15-minute auto-publisher (Vercel Cron)
- `api/setup.ts` — one-time database setup endpoint (loads the seed)
- `server/` — the ported actions, Firestore database layer (`db.ts`),
  data model (`schema.ts`), starting data (`seed.ts`) and publisher
- `client/public/library/` — the six What Happens When videos
