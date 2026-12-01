// Publishing in the standalone deployment.
//
// YouTube is published directly: when a YouTube channel is connected
// through the real OAuth sign-in (see oauth.ts), this copy uploads the
// video to that channel with the stored token and reports the real
// watch URL. For the other platforms this copy holds verified sign-ins
// (Instagram / Facebook / Threads connect for real), but their
// publishing APIs are not wired into this copy, so a dispatch settles
// those targets as failed with the honest reason below — never a fake
// "published". In the Muse version of PostBoard, the user's Muse
// agent posts to those platforms through their connected accounts.
// A channel with no verified sign-in fails with that reason instead.
// The queue, scheduling, Next Available slots and the 15-minute
// auto-publisher all behave exactly as in the original.
import { Timestamp, toDate, type Db } from "./db.js";
import type { PostBoardEnv } from "./env.js";
import {
  fetchPlatformProfile,
  freshAccessToken,
  getConnection,
} from "./oauth.js";
import { fetchBlob } from "./storage.js";
import {
  COLLECTIONS,
  type PostDoc,
  type PostTargetDoc,
} from "./schema.js";

export const NO_PUBLISHER_REASON =
  "Not posted: this standalone copy publishes directly only to YouTube. In the Muse version of PostBoard, your Muse agent posts through your connected accounts.";

async function targetsOfPost(db: Db, postId: number): Promise<PostTargetDoc[]> {
  const snap = await db
    .collection(COLLECTIONS.postTargets)
    .where("postId", "==", postId)
    .get();
  return snap.docs
    .map((d) => d.data() as PostTargetDoc)
    .sort((a, b) => a.id - b.id);
}

/** Settles a post from its targets' states, same rule as the original. */
export async function settlePost(db: Db, postId: number): Promise<void> {
  const targets = await targetsOfPost(db, postId);
  const publishedCount = targets.filter(
    (t) => t.status === "published",
  ).length;
  const settled = targets.every(
    (t) =>
      t.status === "published" || t.status === "failed" || t.status === "skipped",
  );
  if (settled && targets.length > 0) {
    const now = new Date();
    const status =
      publishedCount === targets.length
        ? "published"
        : publishedCount > 0
          ? "partial"
          : "failed";
    await db
      .collection(COLLECTIONS.posts)
      .doc(String(postId))
      .update({
        status,
        publishedAt: publishedCount > 0 ? Timestamp.fromDate(now) : null,
        updatedAt: Timestamp.fromDate(now),
      });
  }
}

type PublishOutcome =
  | {
      ok: true;
      url: string;
      /** Custom-thumbnail result, present only when the post carried one:
       * whether thumbnails.set applied it, and why not when it didn't. */
      thumbnail?: { applied: boolean; reason?: string };
    }
  | { ok: false; reason: string };

function captionFor(post: PostDoc, platform: string): string {
  try {
    const parsed = JSON.parse(post.platformCaptions || "{}") as Record<
      string,
      unknown
    >;
    const v = parsed[platform];
    if (typeof v === "string" && v.trim()) return v.trim();
  } catch {
    // fall through to the main caption
  }
  return post.content;
}

/** Applies the post's custom thumbnail to a freshly uploaded YouTube
 * video with thumbnails.set. Returns null when the post carries no
 * thumbnail. YouTube takes JPG, PNG or GIF up to 2 MB, and the call
 * needs the youtube.upload scope — the same scope the upload itself
 * already uses, so no extra sign-in is needed. A 404 means the video
 * isn't visible to the API yet, so it waits a few seconds and tries
 * once more before giving up. */
async function setYouTubeThumbnail(
  token: string,
  videoId: string,
  post: PostDoc,
  env: PostBoardEnv,
): Promise<{ applied: boolean; reason?: string } | null> {
  const thumbRef = post.thumbnailBlobKey ?? null;
  if (!thumbRef || !thumbRef.startsWith("https://")) return null;
  let bytes: Uint8Array;
  let mime = post.thumbnailMime ?? "";
  try {
    // The thumbnail is a private blob: fetch it with the store token.
    const res = await fetchBlob(thumbRef, env, {
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      return {
        applied: false,
        reason: `the thumbnail file could not be downloaded (HTTP ${res.status})`,
      };
    }
    const ct = res.headers.get("content-type");
    if (!mime && ct) mime = ct;
    bytes = new Uint8Array(await res.arrayBuffer());
  } catch {
    return {
      applied: false,
      reason: "the thumbnail file could not be downloaded",
    };
  }
  if (mime !== "image/jpeg" && mime !== "image/png" && mime !== "image/gif") {
    return {
      applied: false,
      reason: `YouTube only takes JPG, PNG or GIF thumbnails (this one is ${mime || "an unknown type"})`,
    };
  }
  if (bytes.length > 2_000_000) {
    return {
      applied: false,
      reason: `the thumbnail is ${(bytes.length / 1_000_000).toFixed(1)} MB — YouTube's limit is 2 MB`,
    };
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const set = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": mime,
        },
        body: bytes,
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (set.ok) return { applied: true };
    const detail = await set.text().catch(() => "");
    if (set.status === 404 && attempt === 0) {
      // The video can take a moment to become visible to the API.
      await new Promise((r) => setTimeout(r, 8_000));
      continue;
    }
    return {
      applied: false,
      reason: `YouTube refused the thumbnail (${set.status}${detail ? ` — ${detail.slice(0, 200)}` : ""})`,
    };
  }
  return { applied: false, reason: "YouTube refused the thumbnail" };
}

/** Uploads the post's video to the connected YouTube channel for real. */
async function publishToYouTube(
  db: Db,
  post: PostDoc,
  target: PostTargetDoc,
  env: PostBoardEnv,
): Promise<PublishOutcome> {
  const conn = await getConnection(db, target.channelId);
  if (!conn) {
    return {
      ok: false,
      reason:
        "Not posted: this YouTube channel has no verified sign-in in PostBoard — connect it from the Channels page first.",
    };
  }
  const mediaRef = post.mediaBlobKey || post.mediaUrl;
  if (!mediaRef || !mediaRef.startsWith("https://")) {
    return {
      ok: false,
      reason:
        "Not posted: YouTube uploads need the video file itself, and this post's media isn't a file this server can read (the seeded library videos are served as site paths). Attach the video file to the post, then publish again.",
    };
  }
  let token: string;
  try {
    token = (await freshAccessToken(db, conn)).token;
    // Confirm the sign-in is still alive before uploading anything.
    await fetchPlatformProfile("youtube", token);
  } catch (e) {
    return {
      ok: false,
      reason: `Not posted: the YouTube sign-in for this channel couldn't be verified (${e instanceof Error ? e.message : "unknown error"}). Reconnect the channel from the Channels page.`,
    };
  }
  let bytes: Uint8Array;
  let mime = post.mediaMime || "video/mp4";
  try {
    // The video is a private blob: fetch it with the store token.
    const mediaRes = await fetchBlob(mediaRef, env, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!mediaRes.ok) throw new Error(`HTTP ${mediaRes.status}`);
    const ct = mediaRes.headers.get("content-type");
    if (ct && ct.startsWith("video/")) mime = ct;
    bytes = new Uint8Array(await mediaRes.arrayBuffer());
  } catch {
    return {
      ok: false,
      reason: "Not posted: the video file could not be downloaded for the upload. Try publishing again.",
    };
  }
  const caption = captionFor(post, "youtube");
  const title = (post.title || caption || "PostBoard video").slice(0, 100);
  const description = [caption, post.hashtags]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 5000);
  const init = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        snippet: { title, description },
        status: { privacyStatus: "public" },
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!init.ok) {
    const detail = await init.text().catch(() => "");
    return {
      ok: false,
      reason: `Not posted: YouTube refused the upload (${init.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}).`,
    };
  }
  const location = init.headers.get("location");
  if (!location) {
    return { ok: false, reason: "Not posted: YouTube did not start the upload. Try again." };
  }
  const up = await fetch(location, {
    method: "PUT",
    headers: { "content-type": mime },
    body: bytes,
    signal: AbortSignal.timeout(300_000),
  });
  const uj = (await up.json().catch(() => ({}))) as { id?: unknown };
  if (!up.ok || typeof uj.id !== "string") {
    return {
      ok: false,
      reason: `Not posted: the YouTube upload did not finish (${up.status}). Try publishing again.`,
    };
  }
  // The video is live — now apply the custom thumbnail, when the post
  // carries one. A thumbnail failure never un-publishes the video; it
  // is reported on the target instead (see dispatchPublish).
  const thumbnail = await setYouTubeThumbnail(token, uj.id, post, env);
  return {
    ok: true,
    url: `https://www.youtube.com/watch?v=${uj.id}`,
    ...(thumbnail ? { thumbnail } : {}),
  };
}

/**
 * Dispatches one post that is already flipped to "publishing". YouTube
 * targets upload for real when the channel is connected; every other
 * target settles honestly as failed with its reason (see the note at
 * the top of this file).
 */
export async function dispatchPublish(
  db: Db,
  postId: number,
  env: PostBoardEnv,
): Promise<void> {
  const targets = await targetsOfPost(db, postId);
  const active = targets.filter(
    (t) => t.status === "publishing" || t.status === "pending",
  );
  if (active.length === 0) return;
  const postSnap = await db
    .collection(COLLECTIONS.posts)
    .doc(String(postId))
    .get();
  const post = postSnap.exists ? (postSnap.data() as PostDoc) : null;
  for (const t of active) {
    const ref = db.collection(COLLECTIONS.postTargets).doc(String(t.id));
    if (t.platform === "youtube" && post) {
      const outcome = await publishToYouTube(db, post, t, env);
      if (outcome.ok) {
        // The post result states plainly whether the custom thumbnail
        // went on: a failure is written onto the target's note, where
        // the Sent card shows it, so a published video never silently
        // claims a thumbnail it doesn't have. An existing note is kept.
        let note = t.note ?? null;
        if (outcome.thumbnail) {
          const thumbLine = outcome.thumbnail.applied
            ? "Custom thumbnail applied to the YouTube video."
            : `⚠️ Video published, but the custom thumbnail could not be applied: ${outcome.thumbnail.reason ?? "YouTube refused it"}. Set it in YouTube Studio.`;
          note = [note, thumbLine].filter(Boolean).join(" ");
        }
        await ref.update({
          status: "published",
          externalUrl: outcome.url,
          error: null,
          note,
          publishedAt: Timestamp.now(),
        });
      } else {
        await ref.update({
          status: "failed",
          error: outcome.reason,
          publishedAt: null,
        });
      }
      continue;
    }
    const conn = await getConnection(db, t.channelId);
    await ref.update({
      status: "failed",
      error: conn
        ? `Not posted: this channel is connected and verified, but ${t.platform} publishing isn't wired into this standalone copy — it publishes directly only to YouTube. In the Muse version of PostBoard, your Muse agent posts to ${t.platform} through your connected accounts.`
        : "Not posted: this channel has no verified platform sign-in — connect it from the Channels page first.",
      publishedAt: null,
    });
  }
  await settlePost(db, postId);
}

/**
 * The 15-minute auto-publisher (a free external cron service —
 * cron-job.org — pings /api/cron/publish-due every 15 minutes; see
 * api/cron/publish-due.ts): publishes every queued or scheduled post
 * whose time has arrived, and re-sends posts stuck in "publishing" for
 * over 30 minutes. Same logic as the original's publishDuePosts action.
 */
export async function publishDuePosts(
  db: Db,
  env: PostBoardEnv,
): Promise<{ dispatched: number }> {
  const now = new Date();
  let dispatched = 0;
  const dueSnap = await db
    .collection(COLLECTIONS.posts)
    .where("status", "in", ["queued", "scheduled"])
    .get();
  const due = dueSnap.docs
    .map((d) => d.data() as PostDoc)
    .sort((a, b) => {
      const at = toDate(a.scheduledAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bt = toDate(b.scheduledAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return at - bt;
    })
    .slice(0, 50);
  for (const p of due) {
    const scheduledAt = toDate(p.scheduledAt);
    if (!scheduledAt || scheduledAt.getTime() > now.getTime()) continue;
    const targets = await targetsOfPost(db, p.id);
    let any = false;
    for (const t of targets) {
      if (t.status === "pending" || t.status === "failed") {
        await db
          .collection(COLLECTIONS.postTargets)
          .doc(String(t.id))
          .update({ status: "publishing", error: null });
        any = true;
      }
    }
    if (!any) continue;
    await db
      .collection(COLLECTIONS.posts)
      .doc(String(p.id))
      .update({ status: "publishing", updatedAt: Timestamp.fromDate(now) });
    await dispatchPublish(db, p.id, env);
    dispatched++;
  }
  const stuckSnap = await db
    .collection(COLLECTIONS.posts)
    .where("status", "==", "publishing")
    .limit(20)
    .get();
  for (const docSnap of stuckSnap.docs) {
    const p = docSnap.data() as PostDoc;
    const updatedAt = toDate(p.updatedAt);
    if (!updatedAt || now.getTime() - updatedAt.getTime() < 30 * 60_000) continue;
    const targets = await targetsOfPost(db, p.id);
    if (!targets.some((t) => t.status === "publishing")) continue;
    await db
      .collection(COLLECTIONS.posts)
      .doc(String(p.id))
      .update({ updatedAt: Timestamp.fromDate(now) });
    await dispatchPublish(db, p.id, env);
    dispatched++;
  }
  return { dispatched };
}
