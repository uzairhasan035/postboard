// Publishing in the standalone deployment.
//
// YouTube and Facebook publish directly: when a channel is connected
// through the real OAuth sign-in (see oauth.ts), this copy uploads the
// video to YouTube with the stored token and reports the real watch
// URL, and posts to a Facebook Page with the stored Page token and
// reports the real Facebook post URL. For the other platforms this
// copy holds verified sign-ins (Instagram / Threads connect for real),
// but their publishing APIs are not wired into this copy, so a
// dispatch settles those targets as failed with the honest reason
// below — never a fake "published". In the Muse version of PostBoard,
// the user's Muse agent posts to those platforms through their
// connected accounts.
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
import { fetchBlob, fetchMedia } from "./storage.js";
import {
  COLLECTIONS,
  type PostDoc,
  type PostTargetDoc,
} from "./schema.js";

export const NO_PUBLISHER_REASON =
  "Not posted: this standalone copy publishes directly only to YouTube and Facebook. In the Muse version of PostBoard, your Muse agent posts through your connected accounts.";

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
  | { ok: false; reason: string }
  | {
      /** The upload finished, but Facebook is still processing the
       * video — it is NOT published yet. The video id is stored on
       * the target so the 15-minute trigger can re-check its status
       * instead of uploading again. `detail` is the last thing the
       * status check said, so the waiting target can show it. */
      ok: "processing";
      videoId: string;
      url: string;
      detail?: string;
    };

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
  if (!mediaRef) {
    return {
      ok: false,
      reason:
        "Not posted: YouTube uploads need the video file itself — attach the video file to the post, then publish again.",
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
    // The video is a private blob, or a seeded library file served as
    // a site path — fetchMedia reads either form (see storage.ts).
    const mediaRes = await fetchMedia(mediaRef, env, {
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

/* ---------------- Facebook ---------------- */

const FB_GRAPH = "https://graph.facebook.com/v26.0";
// Fallback host for the video status poll ONLY — the old feed-video
// flow proved `fields=status` on v21.0 returns real statuses, and
// v21.0 stays supported until 21 January 2027. Nothing else uses
// this: feed, photos and video_reels stay on v26.0, which is the
// version Meta's Reels guide examples use.
const FB_GRAPH_V21 = "https://graph.facebook.com/v21.0";

/**
 * Turns a Graph API error body into plain words. Code 190 / 102 means
 * the Page sign-in itself is dead (expired or revoked) — the fix is
 * reconnecting the channel; code 200 means the sign-in lacks the
 * permission to publish. Anything else is reported with Facebook's
 * own message, trimmed, so the failure is never a mystery.
 */
function facebookErrorReason(json: unknown): string {
  const err = (json as { error?: unknown } | null)?.error as
    | { message?: unknown; type?: unknown; code?: unknown }
    | undefined;
  const message = typeof err?.message === "string" ? err.message : "";
  const code = typeof err?.code === "number" ? err.code : null;
  if (code === 190 || code === 102) {
    return `Not posted: Facebook says this Page sign-in is no longer valid${message ? ` (${message})` : ""}. Reconnect the Facebook channel from the Channels page.`;
  }
  if (code === 200) {
    return `Not posted: Facebook refused the post — the Page sign-in doesn't have permission to publish${message ? ` (${message})` : ""}. Reconnect the Facebook channel from the Channels page, and check the PostBoard app still has pages_manage_posts.`;
  }
  if (code === 351) {
    return `Not posted: Facebook refused the video file (error 351)${message ? ` — ${message.slice(0, 200)}` : ""}. Meta only accepts a standard MP4 (H.264 video, AAC audio); re-export the video in that format and try again.`;
  }
  return `Not posted: Facebook refused the post${code !== null ? ` (error ${code})` : ""}${message ? ` — ${message.slice(0, 200)}` : ""}.`;
}

/**
 * Downloads the post's attached media for a direct upload to a
 * platform. Uploaded media lives in a private Blob store, so it is
 * fetched here with the store token; a seeded library video is a
 * site-relative path, fetched from the site's own public origin
 * (see fetchMedia) — either way the bytes are sent to the platform,
 * which is never asked to fetch a URL it can't reach.
 *
 * The download is verified: a response whose bytes are short of
 * its Content-Length is a stub file, and uploading a stub is what
 * left Facebook with a 610 KB fragment of a 16 MB Reel — the
 * transfer then "succeeded" and the transcode failed with no
 * reason. A short download fails honestly here, with both counts,
 * instead of being uploaded. Exported for the smoke test.
 */
export async function downloadPostMedia(
  post: PostDoc,
  env: PostBoardEnv,
): Promise<
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; reason: string }
> {
  const mediaRef = post.mediaBlobKey || post.mediaUrl;
  if (!mediaRef) {
    return {
      ok: false,
      reason:
        "Not posted: this post has no media attached. Attach the media file to the post, then publish again.",
    };
  }
  try {
    const mediaRes = await fetchMedia(mediaRef, env, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!mediaRes.ok) throw new Error(`HTTP ${mediaRes.status}`);
    const ct = mediaRes.headers.get("content-type") ?? "";
    const bytes = new Uint8Array(await mediaRes.arrayBuffer());
    const contentLength = mediaRes.headers.get("content-length");
    const expected =
      contentLength !== null ? Number(contentLength) : Number.NaN;
    // Log the download size for seeded site-path videos: the live
    // logging that pins down whether the bytes are already short
    // before the transfer (see the truncated-upload diagnosis).
    if (mediaRef.startsWith("/")) {
      console.log(
        `[publish] download ${mediaRef}: ${bytes.length} bytes (Content-Length ${Number.isFinite(expected) ? expected : "unknown"})`,
      );
    }
    if (
      Number.isFinite(expected) &&
      expected >= 0 &&
      bytes.length !== expected
    ) {
      return {
        ok: false,
        reason: `Not posted: the media file downloaded incompletely — received ${bytes.length.toLocaleString()} of ${expected.toLocaleString()} bytes. Try publishing again.`,
      };
    }
    return {
      ok: true,
      bytes,
      mime: post.mediaMime || ct || "application/octet-stream",
    };
  } catch {
    return {
      ok: false,
      reason:
        "Not posted: the media file could not be downloaded for the upload. Try publishing again.",
    };
  }
}

/** What Facebook says about a video's processing state, from the
 * status poll in checkFacebookVideoStatus (a `fields=status` GET
 * against the video's id — see that function for which id form and
 * version it tries, and why). `ready` means the video
 * is live on the Page — video_status "ready", the publishing phase
 * reporting publish_status "published", or the top-level `published`
 * flag being true (the flag alone never outranks an in-progress
 * transcode — see below); `error` means Facebook rejected it (the
 * reason carries the richest detail available —
 * processing_phase.error first, then publishing_phase.publish_status,
 * otherwise the full raw status object, since the live re-posts came
 * back with only phase.status "complete", which names no real cause);
 * `processing` means it is still being worked on; `unknown` means the
 * check itself could not get an answer. Both non-terminal states
 * carry a `detail` string — the raw status, or why the check failed
 * — so the caller can write it onto the target instead of swallowing
 * it: a post reading "Publishing…" forever with no reason is the bug
 * this fixes. */
type FacebookVideoStatus =
  | { state: "ready" }
  | { state: "processing"; detail?: string }
  | { state: "error"; reason: string }
  | { state: "unknown"; detail?: string };

/** Turns a failed status GET into plain words for the diagnostic. */
function statusGetDetail(httpStatus: number, json: unknown): string {
  const err = (json as { error?: { message?: unknown; code?: unknown } })
    ?.error;
  const message = typeof err?.message === "string" ? err.message : "";
  const code = typeof err?.code === "number" ? err.code : null;
  return `The status check failed (HTTP ${httpStatus}${code !== null ? `, Facebook error ${code}` : ""}${message ? `: ${message}` : ""}).`;
}

/** Reads the copyright check for a video, on its own best-effort
 * GET — never as part of the deciding status poll. One invalid
 * field fails the whole Graph request, and the combined
 * fields=status,copyright_check_information poll is what wedged the
 * previous version (error 100, silently read as "still processing"
 * forever), so the copyright read lives here, with its own short
 * timeout, and a failure simply means no copyright detail. Only
 * used to enrich an error reason. */
async function fetchCopyrightInfo(
  videoId: string,
  token: string,
): Promise<unknown> {
  try {
    const res = await fetch(
      `${FB_GRAPH}/${encodeURIComponent(videoId)}?fields=copyright_check_information`,
      {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return undefined;
    const json = await res.json().catch(() => undefined);
    return (json as { copyright_check_information?: unknown })
      ?.copyright_check_information;
  } catch {
    return undefined;
  }
}

/** How long a Facebook video target may sit in "publishing" before
 * the 15-minute re-check fails it with the last status Facebook
 * gave, instead of reading "Publishing…" forever. Two hours is far
 * past any real transcode of a 35–40 second clip. */
export const FACEBOOK_VIDEO_STUCK_AFTER_MS = 2 * 60 * 60_000;

/** True once a target has been stuck in "publishing" since `since`.
 * Exported for the smoke test. */
export function facebookVideoStuckSince(
  since: Date | null,
  now: Date,
): boolean {
  return (
    since !== null &&
    now.getTime() - since.getTime() >= FACEBOOK_VIDEO_STUCK_AFTER_MS
  );
}

/** Waits for a Facebook video to become ready, for the Reels flow's
 * check-before-finish step and the post-finish poll. `ready` means
 * the video is live (see checkFacebookVideoStatus); `timeout` means
 * it never became ready inside the window — the caller decides
 * whether to finish anyway (before finish) or keep waiting (after
 * finish); `error` carries Facebook's real reason. `detail` on a
 * timeout is the last thing the status check said, so a target left
 * waiting can show it instead of silence. Exported for the smoke
 * test; the production callers pass the defaults (10 attempts at
 * 12 seconds ≈ 2 minutes before finish, 6 attempts ≈ 1 minute
 * after it). */
export async function waitForFacebookVideoReady(
  videoId: string,
  token: string,
  attempts = 10,
  delayMs = 12_000,
  pageId?: string,
): Promise<
  | { state: "ready" }
  | { state: "timeout"; detail?: string }
  | { state: "error"; reason: string }
> {
  let lastDetail: string | undefined;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const st = await checkFacebookVideoStatus(videoId, token, pageId);
    if (st.state === "ready") return { state: "ready" };
    if (st.state === "error") return { state: "error", reason: st.reason };
    lastDetail = st.detail;
  }
  return { state: "timeout", detail: lastDetail };
}

/** The result of fetching a Reels video's raw status body — shared
 * by the status poll and the upload-progress check so both read the
 * same object the same way. */
type FacebookStatusFetch =
  | { ok: true; body: unknown; statusId: string }
  | { ok: false; detail: string; terminalReason?: string };

/** Fetches a Reels video's status body with the deciding GET, tried
 * as a chain of candidate reads — the first one that returns a body
 * carrying a `status` object wins.
 *
 * Why a chain: the previous poll asked for
 * `GET /v26.0/{video-id}?fields=status,published` and every call
 * failed with HTTP 400, Facebook error 12 — "(#12) singular
 * statuses API is deprecated for versions v2.4 and higher" — and
 * the fallback `fields=status` alone failed the same way. That
 * error is about the OBJECT, not the fields: error 12 in its
 * "singular statuses" form means Meta resolved the id as a
 * status-update (post) object, and bare-ID reads of post-like
 * objects have been deprecated since v2.4. The id being read was
 * finish's `post_id` — the published Reel's POST — not the
 * start-phase `video_id`: a Post read by bare numeric id is the
 * deprecated singular-statuses API, and a Post has no `status`
 * field, so no read of it can ever return a transcode state.
 * That is why the 11:31 post sat in "publishing" until the
 * 2-hour bound failed it. The poll must always read the Video
 * node id from the start phase (see publishFacebookVideo); the
 * finish `post_id` is only a link target, never a polled id.
 * The `status` field itself is NOT the problem: Meta's Reels
 * Publishing guide documents `GET /v26.0/{video-id}?fields=status`
 * as the status check, and the v26.0 changelog lists no removal
 * of it — so the deciding GET asks for `fields=status` only
 * (the `published` field is dropped: Meta's Video reference does
 * not list it, and it adds nothing the status object doesn't
 * already say).
 *
 * Candidates, in order:
 *  1. bare video id on v26.0 — Meta's documented Reels status call;
 *  2. bare video id on v21.0 — the old flow's proven combination
 *     (v21.0 stays supported until 21 January 2027).
 * The composite `{page-id}_{video-id}` form is deliberately NOT
 * tried: it resolves to the Reel's Post, which has no `status`
 * field, so it could only ever answer "without a status object"
 * (or error 100) and never return a transcode state.
 * A 190/102 anywhere is a token problem and fails terminally at
 * once. Any other failure moves to the next candidate. If none
 * returns a status object, the result carries the detail naming
 * EVERY attempt's error — a failed GET must never again read as
 * silent "still processing". */
async function fetchFacebookVideoStatusBody(
  videoId: string,
  token: string,
  pageId?: string,
): Promise<FacebookStatusFetch> {
  const candidates: { label: string; url: string; id: string }[] = [];
  candidates.push({
    label: `video id ${videoId} on v26.0`,
    url: `${FB_GRAPH}/${encodeURIComponent(videoId)}?fields=status`,
    id: videoId,
  });
  candidates.push({
    label: `video id ${videoId} on v21.0`,
    url: `${FB_GRAPH_V21}/${encodeURIComponent(videoId)}?fields=status`,
    id: videoId,
  });
  const failures: string[] = [];
  for (const candidate of candidates) {
    let res: Response;
    try {
      res = await fetch(candidate.url, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      failures.push(
        `${candidate.label}: could not reach Facebook (${e instanceof Error ? e.message : "request failed"})`,
      );
      continue;
    }
    const body = (await res.json().catch(() => ({}))) as unknown;
    if (!res.ok) {
      const code = (body as { error?: { code?: unknown } })?.error?.code;
      if (code === 190 || code === 102) {
        return {
          ok: false,
          detail: statusGetDetail(res.status, body),
          terminalReason: facebookErrorReason(body),
        };
      }
      failures.push(
        `${candidate.label}: ${statusGetDetail(res.status, body)}`,
      );
      continue;
    }
    // Only a body carrying the status object counts as a status
    // read. A body without one (e.g. a Post node, which has
    // `is_published` but no `status` field and no transcode state)
    // is not a usable status read: accepting it would turn
    // "published post, video still processing" into a fake ready.
    // That answer is not usable: try the next form.
    const statusObj = (body as { status?: unknown })?.status;
    if (!statusObj || typeof statusObj !== "object") {
      failures.push(`${candidate.label}: answered without a status object`);
      continue;
    }
    return { ok: true, body, statusId: candidate.id };
  }
  return {
    ok: false,
    detail: `The status check failed — ${failures.join("; ")}.`,
  };
}

/** What the upload-progress check returns: how many bytes Meta
 * actually has for the video, and the video's own status. Exported
 * for the smoke test. */
export type FacebookUploadProgress =
  | { ok: true; bytesTransferred: number; videoStatus: string }
  | { ok: false; detail: string };

/** Reads how many bytes Meta has for a Reel upload, from the status
 * object's uploading_phase.bytes_transferred — the only trustworthy
 * byte count: Meta's rupload POST answers {"success": true} with no
 * offsets, so the upload response itself can never say how much
 * landed. A video already in "error" fails here with the raw
 * status, so the transfer loop never keeps feeding a dead upload.
 * Exported for the smoke test. */
export async function checkFacebookUploadProgress(
  videoId: string,
  token: string,
  pageId?: string,
): Promise<FacebookUploadProgress> {
  const fetched = await fetchFacebookVideoStatusBody(videoId, token, pageId);
  if (!fetched.ok) {
    return { ok: false, detail: fetched.terminalReason ?? fetched.detail };
  }
  const status = (fetched.body as { status?: unknown })?.status as
    | {
        video_status?: unknown;
        uploading_phase?: { status?: unknown; bytes_transferred?: unknown };
      }
    | undefined;
  const videoStatus =
    typeof status?.video_status === "string" ? status.video_status : "";
  if (videoStatus === "error") {
    return {
      ok: false,
      detail: `Facebook reported the video as error — ${JSON.stringify(status ?? {}).slice(0, 400)}`,
    };
  }
  const bytes = status?.uploading_phase?.bytes_transferred;
  if (typeof bytes !== "number") {
    return {
      ok: false,
      detail: `Facebook's status answered without uploading_phase.bytes_transferred — ${JSON.stringify(status ?? {}).slice(0, 300)}`,
    };
  }
  return { ok: true, bytesTransferred: bytes, videoStatus };
}

export async function checkFacebookVideoStatus(
  videoId: string,
  token: string,
  pageId?: string,
): Promise<FacebookVideoStatus> {
  const fetched = await fetchFacebookVideoStatusBody(videoId, token, pageId);
  if (!fetched.ok) {
    if (fetched.terminalReason) {
      return { state: "error", reason: fetched.terminalReason };
    }
    return { state: "unknown", detail: fetched.detail };
  }
  const json = fetched.body;
  // The id form that produced the accepted status body — the
  // copyright enrichment below reads the same object, so it uses
  // this id instead of guessing.
  const statusId = fetched.statusId;
  const status = (json as { status?: unknown })?.status as
    | {
        video_status?: unknown;
        processing_phase?: {
          status?: unknown;
          // Meta's field is the singular `error` — the earlier code
          // read `errors[]`, which never exists on this object.
          error?: unknown;
          errors?: { message?: unknown }[];
        };
        publishing_phase?: {
          status?: unknown;
          publish_status?: unknown;
          publish_time?: unknown;
        };
      }
    | undefined;
  // The top-level `published` flag is read alongside `status`
  // (both names are accepted — Meta's field is `published`). It
  // counts as a ready signal, but it never outranks an in-progress
  // transcode: if Meta set the flag at finish time, a video still
  // processing would otherwise read as published before it can be
  // watched — the fake-"Sent" the previous fixes kept chasing.
  const publishedTop =
    (json as { published?: unknown })?.published === true ||
    (json as { is_published?: unknown })?.is_published === true;
  const videoStatus =
    typeof status?.video_status === "string" ? status.video_status : "";
  const publishStatus = status?.publishing_phase?.publish_status;
  const readyByFlag =
    publishedTop &&
    videoStatus !== "processing" &&
    videoStatus !== "uploading" &&
    videoStatus !== "upload_complete" &&
    videoStatus !== "error";
  if (publishStatus === "published" || videoStatus === "ready" || readyByFlag) {
    return { state: "ready" };
  }
  if (videoStatus === "error") {
    const phase = status?.processing_phase;
    // Meta reports the processing error in the singular `error`
    // field; the plural `errors[]` is kept only as a fallback in
    // case an older response shape ever carries it.
    const phaseError =
      typeof phase?.error === "string" && phase.error.length > 0
        ? phase.error
        : phase?.errors?.find((e) => typeof e?.message === "string")
            ?.message;
    const publishStatusText =
      typeof publishStatus === "string" && publishStatus.length > 0
        ? `publishing_phase.publish_status: ${JSON.stringify(publishStatus)}`
        : "";
    // The live re-posts came back with no usable message in
    // processing_phase — only phase.status "complete", which is
    // not a real error. So when there is no error message, dump
    // the full raw status object instead: the real reason is hiding
    // in there somewhere, and a cryptic single word tells nobody
    // anything.
    const detail =
      typeof phaseError === "string" && phaseError.length > 0
        ? phaseError
        : publishStatusText.length > 0
          ? `${publishStatusText} — ${JSON.stringify(status ?? {}).slice(0, 600)}`
          : JSON.stringify(status ?? {}).slice(0, 600);
    // A copyright check result (if Meta returned one) is part of
    // the verdict too — include it when present. It is read on its
    // own best-effort GET (see fetchCopyrightInfo), never inside
    // the deciding poll.
    const copyright = await fetchCopyrightInfo(statusId, token);
    const copyrightText =
      copyright !== undefined && copyright !== null
        ? ` Copyright check: ${JSON.stringify(copyright).slice(0, 300)}.`
        : "";
    // A top-level error object (if Meta returned one alongside the
    // status) carries its own message/code — include it too.
    const topError = (
      json as { error?: { message?: unknown; code?: unknown } }
    )?.error;
    const topMsg =
      typeof topError?.message === "string" ? topError.message : "";
    const topCode =
      typeof topError?.code === "number" ? topError.code : null;
    const topDetail =
      topMsg || topCode !== null
        ? ` Facebook error${topCode !== null ? ` ${topCode}` : ""}${topMsg ? `: ${topMsg}` : ""}.`
        : "";
    // Avoid a doubled full stop when the detail itself ends in one.
    const detailText = detail.endsWith(".") ? detail.slice(0, -1) : detail;
    return {
      state: "error",
      reason: `Not posted: Facebook could not process the video — ${detailText}.${copyrightText}${topDetail} The file may not meet Facebook's format requirements; re-export it as a standard MP4 (H.264 video, AAC stereo audio) and try again.`,
    };
  }
  return {
    state: "processing",
    detail: `Facebook is still processing the video — ${JSON.stringify(status ?? {}).slice(0, 400)}`,
  };
}

/** One chunk POST to Meta's rupload endpoint. Returns the numeric
 * end_offset Meta reported, if any — rupload normally answers
 * {"success": true} with no offsets at all, which is NOT a byte
 * count and must never be read as one (see the transfer loop). */
async function postReelChunk(
  uploadUrl: string,
  token: string,
  chunk: Uint8Array,
  offset: number,
  fileSize: number,
): Promise<
  | { ok: true; endOffset: number | null }
  | { ok: false; reason: string }
> {
  const res = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      authorization: `OAuth ${token}`,
      offset: String(offset),
      file_size: String(fileSize),
      "content-type": "application/octet-stream",
    },
    body: chunk,
    signal: AbortSignal.timeout(300_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    start_offset?: unknown;
    end_offset?: unknown;
  };
  if (!res.ok) {
    return { ok: false, reason: facebookErrorReason(json) };
  }
  return {
    ok: true,
    endOffset: typeof json.end_offset === "number" ? json.end_offset : null,
  };
}

/** Confirms, from the status, how many bytes Meta has for the
 * upload — the transfer loop's only trustworthy byte count. A chunk
 * that made no confirmed progress gets one short re-check (Meta
 * can lag a moment behind the POST) and then fails honestly with
 * the counts, instead of sailing on to finish with a stub file. */
async function verifyUploadProgress(
  videoId: string,
  token: string,
  pageId: string,
  offset: number,
  fileSize: number,
): Promise<{ ok: true; bytes: number } | { ok: false; reason: string }> {
  const progress = await checkFacebookUploadProgress(videoId, token, pageId);
  if (!progress.ok) {
    return {
      ok: false,
      reason: `Not posted: the Reel upload could not be verified — ${progress.detail} Try publishing again.`,
    };
  }
  if (progress.bytesTransferred > offset) {
    return { ok: true, bytes: progress.bytesTransferred };
  }
  // Meta may lag a moment behind the POST; one short re-check
  // before calling the chunk stuck.
  await new Promise((r) => setTimeout(r, 5_000));
  const retry = await checkFacebookUploadProgress(videoId, token, pageId);
  if (!retry.ok) {
    return {
      ok: false,
      reason: `Not posted: the Reel upload could not be verified — ${retry.detail} Try publishing again.`,
    };
  }
  if (retry.bytesTransferred <= offset) {
    return {
      ok: false,
      reason: `Not posted: Facebook's Reel upload made no progress — Meta has ${retry.bytesTransferred.toLocaleString()} of ${fileSize.toLocaleString()} bytes. Try publishing again.`,
    };
  }
  return { ok: true, bytes: retry.bytesTransferred };
}

/**
 * Publishes a video to the Page as a Reel, with Meta's Reels flow on
 * the /{page-id}/video_reels edge (graph v26.0).
 *
 * Why not the feed-video /{page-id}/videos edge any more: the videos
 * PostBoard posts are vertical 9:16 shorts, which by Facebook's own
 * product definition are Reels — and since Meta's June 2025 change
 * every new Facebook video is shared as a Reel. The old code used
 * Meta's chunked upload on the /{page-id}/videos edge, and every
 * video through it came back the same way: upload finished,
 * processing finished, but publishing_phase "not_started" and
 * video_status "error", with no reason in the response. The upload
 * and the file were both proven fine (the live-served bytes match
 * the re-encoded file exactly), so the /videos edge was never
 * starting the publish step for a vertical short. The Reels flow is
 * the flow Meta documents for exactly this shape of video, and it is
 * the hypothesis the next live re-post will confirm or disprove.
 *
 * The flow is: start (POST /{page-id}/video_reels with
 * upload_phase=start — Meta returns the video id AND the upload_url
 * to send the bytes to), transfer (the raw bytes go to that
 * upload_url on rupload.facebook.com, with the token in an
 * `Authorization: OAuth` header — NOT Bearer — plus `offset` and
 * `file_size` headers; the file goes up in 1 MiB chunks, each
 * verified against the status's uploading_phase.bytes_transferred
 * and resuming from the last confirmed offset, and completeness
 * is verified from the status before finish), finish (POST
 * /{page-id}/video_reels
 * with upload_phase=finish, the video id, video_state=PUBLISHED,
 * title and description — this is the publish step). The Page token
 * is used throughout, exactly as the photo path already does. Any
 * phase that fails returns Facebook's real error — never a fake
 * "published".
 *
 * Do not move the transfer back to graph.facebook.com: the bytes
 * belong on rupload.facebook.com, and the old /{page-id}/videos
 * transfer (video_file_chunk parts on graph.facebook.com) is the
 * flow that left publishing never started.
 *
 * Exported for the smoke test, like checkFacebookVideoStatus.
 */
export async function publishFacebookVideo(
  pageId: string,
  token: string,
  post: PostDoc,
  media: { bytes: Uint8Array; mime: string },
  caption: string,
): Promise<PublishOutcome> {
  const auth = { authorization: `Bearer ${token}` };
  const fileSize = media.bytes.length;

  // Start: open a Reel upload; Meta returns the video id and the
  // upload_url the bytes go to.
  const startRes = await fetch(`${FB_GRAPH}/${pageId}/video_reels`, {
    method: "POST",
    headers: {
      ...auth,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      upload_phase: "start",
    }).toString(),
    signal: AbortSignal.timeout(60_000),
  });
  const startJson = (await startRes.json().catch(() => ({}))) as {
    video_id?: unknown;
    upload_url?: unknown;
  };
  // The start phase is the only phase that returns the video id —
  // finish only reports success. Keep it from here through transfer
  // and finish; without it a successful upload has no id to report.
  const startVideoId =
    typeof startJson.video_id === "string"
      ? startJson.video_id
      : typeof startJson.video_id === "number"
        ? String(startJson.video_id)
        : null;
  const uploadUrl =
    typeof startJson.upload_url === "string" ? startJson.upload_url : null;
  if (!startRes.ok || !startVideoId || !uploadUrl) {
    return { ok: false, reason: facebookErrorReason(startJson) };
  }

  // Transfer: the raw bytes go to the upload_url on
  // rupload.facebook.com. The token goes in an `Authorization: OAuth`
  // header — the rupload host does not take Bearer — with the byte
  // offset and the total file size as headers. The file goes up in
  // 1 MiB chunks (Meta's resumable guidance: chunk sizes up to 1 MB
  // for stability), and after each chunk the loop verifies against
  // the status's uploading_phase.bytes_transferred and resumes from
  // the last confirmed offset. rupload answers {"success": true}
  // with no offsets on a successful POST, so a 2xx must NEVER be
  // read as "the chunk landed whole" — the old code did exactly
  // that, which is how a 610 KB stub of a 16 MB file sailed
  // through to finish. A numeric end_offset that advances is a
  // confirmed offset and is used; anything else is verified via
  // the status.
  const CHUNK_SIZE = 1_048_576;
  let offset = 0;
  while (offset < fileSize) {
    const chunkEnd = Math.min(offset + CHUNK_SIZE, fileSize);
    const posted = await postReelChunk(
      uploadUrl,
      token,
      media.bytes.slice(offset, chunkEnd),
      offset,
      fileSize,
    );
    if (!posted.ok) {
      return { ok: false, reason: posted.reason };
    }
    if (posted.endOffset !== null && posted.endOffset > offset) {
      offset = Math.min(posted.endOffset, fileSize);
      continue;
    }
    const confirmed = await verifyUploadProgress(
      startVideoId,
      token,
      pageId,
      offset,
      fileSize,
    );
    if (!confirmed.ok) {
      return { ok: false, reason: confirmed.reason };
    }
    offset = Math.min(confirmed.bytes, fileSize);
  }

  // Verify completeness from the status before finish: the loop
  // above only advances on confirmed bytes, but confirm once more
  // here — if Meta is short (for example the loop ended on a
  // reported end_offset the status disagrees with), resume from
  // bytes_transferred in 1 MiB chunks until the counts match.
  // Never call finish on an incomplete upload.
  const finalCheck = await checkFacebookUploadProgress(
    startVideoId,
    token,
    pageId,
  );
  if (!finalCheck.ok) {
    return {
      ok: false,
      reason: `Not posted: the Reel upload could not be verified before publishing — ${finalCheck.detail} Try publishing again.`,
    };
  }
  let transferred = finalCheck.bytesTransferred;
  for (let round = 0; round < 8 && transferred < fileSize; round++) {
    const chunkEnd = Math.min(transferred + CHUNK_SIZE, fileSize);
    const posted = await postReelChunk(
      uploadUrl,
      token,
      media.bytes.slice(transferred, chunkEnd),
      transferred,
      fileSize,
    );
    if (!posted.ok) {
      return { ok: false, reason: posted.reason };
    }
    const confirmed = await verifyUploadProgress(
      startVideoId,
      token,
      pageId,
      transferred,
      fileSize,
    );
    if (!confirmed.ok) {
      return { ok: false, reason: confirmed.reason };
    }
    transferred = Math.min(confirmed.bytes, fileSize);
  }
  if (transferred < fileSize) {
    return {
      ok: false,
      reason: `Not posted: Facebook received only ${transferred.toLocaleString()} of ${fileSize.toLocaleString()} bytes for this video. Try publishing again.`,
    };
  }

  // Meta's documented Reels order is Start → Upload → check the
  // status until the video is ready → Finish. The previous code
  // finished immediately after the transfer, so the finish call ran
  // while the video was still registering — a candidate for why the
  // publish step never started. Wait for "ready" here (bounded to
  // ~2 minutes). If the video errors while waiting, fail honestly
  // instead of finishing a dead upload. If it is still processing
  // when the window ends, finish anyway: the post-finish poll and
  // the 15-minute re-check still guard the outcome, and bailing
  // here would strand the video with no finish step at all (the
  // re-check path only re-reads status, it never finishes).
  const preFinish = await waitForFacebookVideoReady(
    startVideoId,
    token,
    10,
    12_000,
    pageId,
  );
  if (preFinish.state === "error") {
    return { ok: false, reason: preFinish.reason };
  }

  // Finish: this is the publish step — video_state=PUBLISHED with
  // the title and description.
  const finishParams = new URLSearchParams({
    upload_phase: "finish",
    video_id: startVideoId,
    video_state: "PUBLISHED",
  });
  if (post.title?.trim()) {
    finishParams.set("title", post.title.trim().slice(0, 255));
  }
  finishParams.set("description", caption);
  const finishRes = await fetch(
    `${FB_GRAPH}/${pageId}/video_reels`,
    {
      method: "POST",
      headers: {
        ...auth,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: finishParams.toString(),
      signal: AbortSignal.timeout(120_000),
    },
  );
  const finishJson = (await finishRes.json().catch(() => ({}))) as {
    success?: unknown;
    video_id?: unknown;
    post_id?: unknown;
    id?: unknown;
  };
  if (!finishRes.ok || finishJson.success === false) {
    return { ok: false, reason: facebookErrorReason(finishJson) };
  }
  // Finish's `post_id` is the published Reel's POST id — a Post
  // node. It is only a link target. The status poll must always
  // read the start-phase `video_id`, a Video node: reading a Post
  // id by bare id is the deprecated singular-statuses API (error
  // 12), and a Post has no `status` field, so polling it can never
  // return a transcode state. That is why the 11:31 post sat in
  // "publishing" until the 2-hour bound: every re-check polled a
  // Post. Keep the two ids separate — `statusVideoId` for every
  // poll and for the stored `facebookVideoId`, `publishedId` only
  // for the link URL. If finish carries no id at all, fall back to
  // the start-phase id for the link too; if neither phase gave one,
  // fail honestly rather than inventing an id — the video may still
  // be on the Page.
  const statusVideoId = startVideoId;
  const publishedId =
    typeof finishJson.post_id === "string"
      ? finishJson.post_id
      : typeof finishJson.video_id === "string"
        ? finishJson.video_id
        : typeof finishJson.id === "string"
          ? finishJson.id
          : typeof finishJson.post_id === "number"
            ? String(finishJson.post_id)
            : typeof finishJson.video_id === "number"
              ? String(finishJson.video_id)
              : typeof finishJson.id === "number"
                ? String(finishJson.id)
                : startVideoId;
  if (!publishedId) {
    return {
      ok: false,
      reason:
        "Not posted: Facebook accepted the video upload but returned no video id. Check the Page — the video may still appear once processed.",
    };
  }
  // Finish only means the bytes arrived — Facebook still has to
  // transcode the video, and a file it can't process never appears
  // on the Page even though the upload "succeeded". So poll the
  // video's status — always the start-phase video id (see above),
  // never the finish post id: ready means it really published;
  // error means Facebook rejected it, and the real cause belongs
  // on the target. If it is still processing when the window ends,
  // do NOT call it published — return "processing" and the target
  // keeps the video id for the 15-minute trigger to re-check
  // instead of uploading again. The last thing the status check
  // said travels on the outcome, so the target can show it while
  // it waits.
  const postFinish = await waitForFacebookVideoReady(
    statusVideoId,
    token,
    6,
    12_000,
    pageId,
  );
  if (postFinish.state === "ready") {
    return { ok: true, url: `https://www.facebook.com/${publishedId}` };
  }
  if (postFinish.state === "error") {
    return { ok: false, reason: postFinish.reason };
  }
  return {
    ok: "processing",
    videoId: statusVideoId,
    url: `https://www.facebook.com/${publishedId}`,
    detail: postFinish.detail,
  };
}

/**
 * Re-checks a Facebook video whose upload finished but whose
 * processing was still pending. Returns ready (the video is live on
 * the Page), error (Facebook rejected it while processing — the real
 * cause), or processing (still working on it — the target stays in
 * "publishing" and the next 15-minute tick looks again). Never
 * re-uploads: the bytes are already on Facebook's servers.
 */
async function recheckFacebookVideoTarget(
  db: Db,
  target: PostTargetDoc,
  env: PostBoardEnv,
): Promise<
  | { ok: true; url: string }
  | { ok: false; reason: string }
  | { ok: "processing"; detail?: string }
> {
  const videoId = target.facebookVideoId;
  if (!videoId) return { ok: "processing" };
  const conn = await getConnection(db, target.channelId);
  if (!conn || !conn.accountId) {
    return {
      ok: false,
      reason:
        "Not posted: this Facebook channel has no verified sign-in in PostBoard — connect it from the Channels page first.",
    };
  }
  let token: string;
  try {
    token = (await freshAccessToken(db, conn)).token;
  } catch (e) {
    return {
      ok: false,
      reason: `Not posted: the Facebook sign-in for this channel couldn't be verified (${e instanceof Error ? e.message : "unknown error"}). Reconnect the channel from the Channels page.`,
    };
  }
  const st = await checkFacebookVideoStatus(videoId, token, conn.accountId);
  if (st.state === "ready") {
    return { ok: true, url: `https://www.facebook.com/${videoId}` };
  }
  if (st.state === "error") {
    return { ok: false, reason: st.reason };
  }
  // Still processing, or the check itself failed — not settled.
  // The detail travels back so the target can show what Facebook
  // last said instead of a bare "Publishing…".
  return { ok: "processing", detail: st.detail };
}

/**
 * Publishes the post to the connected Facebook Page for real, using
 * the Page access token stored at connect time (conn.accessToken holds
 * the Page token and conn.accountId the Page id — see oauth.ts).
 *
 * Text-only → POST /{page-id}/feed. Photo → multipart POST
 * /{page-id}/photos. Video → Meta's Reels flow on the
 * /{page-id}/video_reels edge (see publishFacebookVideo). The media bytes
 * are sent by this server — the store is private, so Facebook could
 * never fetch a URL for them. Returns the real Facebook post URL on
 * success.
 */
async function publishToFacebook(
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
        "Not posted: this Facebook channel has no verified sign-in in PostBoard — connect it from the Channels page first.",
    };
  }
  if (!conn.accountId) {
    return {
      ok: false,
      reason:
        "Not posted: PostBoard doesn't know which Facebook Page this channel is. Reconnect the Facebook channel from the Channels page.",
    };
  }
  let token: string;
  try {
    token = (await freshAccessToken(db, conn)).token;
  } catch (e) {
    return {
      ok: false,
      reason: `Not posted: the Facebook sign-in for this channel couldn't be verified (${e instanceof Error ? e.message : "unknown error"}). Reconnect the channel from the Channels page.`,
    };
  }
  const caption = [captionFor(post, "facebook"), post.hashtags]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 60000);
  const pageId = encodeURIComponent(conn.accountId);
  const auth = { authorization: `Bearer ${token}` };
  const mediaRef = post.mediaBlobKey || post.mediaUrl;

  if (!mediaRef) {
    // Text-only post.
    const res = await fetch(`${FB_GRAPH}/${pageId}/feed`, {
      method: "POST",
      headers: {
        ...auth,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ message: caption }).toString(),
      signal: AbortSignal.timeout(60_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: unknown };
    if (!res.ok || typeof json.id !== "string") {
      return { ok: false, reason: facebookErrorReason(json) };
    }
    return { ok: true, url: `https://www.facebook.com/${json.id}` };
  }

  const media = await downloadPostMedia(post, env);
  if (!media.ok) return { ok: false, reason: media.reason };
  const isVideo = media.mime.startsWith("video/");
  const isImage = media.mime.startsWith("image/");
  if (!isVideo && !isImage) {
    return {
      ok: false,
      reason: `Not posted: Facebook can't post a file of this type (${media.mime}). Attach a photo or a video instead.`,
    };
  }
  if (isVideo) {
    return publishFacebookVideo(pageId, token, post, media, caption);
  }
  const form = new FormData();
  form.append(
    "source",
    new Blob([media.bytes], { type: media.mime }),
    post.mediaName || "photo.jpg",
  );
  form.append("message", caption);
  const res = await fetch(`${FB_GRAPH}/${pageId}/photos`, {
    method: "POST",
    headers: auth,
    body: form,
    signal: AbortSignal.timeout(300_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: unknown;
    post_id?: unknown;
  };
  if (!res.ok || typeof json.id !== "string") {
    return { ok: false, reason: facebookErrorReason(json) };
  }
  const postId = typeof json.post_id === "string" ? json.post_id : json.id;
  return { ok: true, url: `https://www.facebook.com/${postId}` };
}

/**
 * Dispatches one post that is already flipped to "publishing". YouTube
 * and Facebook targets publish for real when the channel is connected;
 * every other target settles honestly as failed with its reason (see
 * the note at the top of this file).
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
    // A Facebook video whose upload finished but whose processing
    // was still pending: re-check its status instead of uploading
    // it again — the bytes are already on Facebook's servers.
    if (
      t.platform === "facebook" &&
      t.status === "publishing" &&
      t.facebookVideoId
    ) {
      const re = await recheckFacebookVideoTarget(db, t, env);
      if (re.ok === true) {
        await ref.update({
          status: "published",
          externalUrl: re.url,
          facebookVideoId: null,
          publishingSince: null,
          error: null,
          publishedAt: Timestamp.now(),
        });
      } else if (re.ok === false) {
        await ref.update({
          status: "failed",
          error: re.reason,
          facebookVideoId: null,
          publishingSince: null,
          publishedAt: null,
        });
      } else {
        // Still not settled: write the last check outcome onto the
        // target, so the detail card shows what Facebook last said
        // instead of a bare "Publishing…", and fail the target
        // once it has been stuck in "publishing" for over 2 hours
        // — a video that never leaves processing must eventually
        // get a terminal state with a reason. The clock starts
        // when the target entered "publishing"; a target created
        // before this field existed falls back to when its post
        // entered "publishing" (the post's updatedAt).
        const since =
          toDate(t.publishingSince) ?? toDate(post?.updatedAt) ?? null;
        if (facebookVideoStuckSince(since, new Date())) {
          await ref.update({
            status: "failed",
            error: `Not posted: Facebook kept the video in processing for over 2 hours without publishing it.${re.detail ? ` Last status from Facebook: ${re.detail}` : ""}`,
            facebookVideoId: null,
            publishingSince: null,
            publishedAt: null,
          });
        } else {
          await ref.update({
            error: re.detail ?? null,
            // First re-check after this deploy: pin the clock to
            // when the post entered "publishing", so the bound
            // measures from the real start and not from now.
            ...(t.publishingSince
              ? {}
              : { publishingSince: post?.updatedAt ?? Timestamp.now() }),
          });
        }
      }
      // Still processing: leave the target in "publishing" with the
      // video id — the next 15-minute tick re-checks it.
      continue;
    }
    if ((t.platform === "youtube" || t.platform === "facebook") && post) {
      const outcome =
        t.platform === "youtube"
          ? await publishToYouTube(db, post, t, env)
          : await publishToFacebook(db, post, t, env);
      if (outcome.ok === true) {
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
          facebookVideoId: null,
        });
      } else if (outcome.ok === "processing") {
        // The upload finished but Facebook is still processing the
        // video: keep the target in "publishing" with the video id
        // stored, so the 15-minute trigger re-checks its status
        // instead of uploading again. The post stays "publishing"
        // until the video is ready or rejected. The last thing the
        // status check said is written onto the target so the
        // detail card shows it while it waits, and the clock the
        // 2-hour bound measures from starts now.
        await ref.update({
          status: "publishing",
          externalUrl: outcome.url,
          facebookVideoId: outcome.videoId,
          publishingSince: Timestamp.now(),
          error: outcome.detail ?? null,
          publishedAt: null,
        });
      } else {
        await ref.update({
          status: "failed",
          error: outcome.reason,
          publishedAt: null,
          facebookVideoId: null,
        });
      }
      continue;
    }
    const conn = await getConnection(db, t.channelId);
    await ref.update({
      status: "failed",
      error: conn
        ? `Not posted: this channel is connected and verified, but ${t.platform} publishing isn't wired into this standalone copy — it publishes directly only to YouTube and Facebook. In the Muse version of PostBoard, your Muse agent posts to ${t.platform} through your connected accounts.`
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
  // Videos whose upload finished but whose processing was still
  // pending: re-check their status on every tick instead of
  // re-uploading. A status check is a single cheap GET, so unlike
  // the stuck branch below it does not wait 30 minutes — the video
  // is usually ready (or rejected, with the real cause) within a
  // tick or two of finishing.
  const rechecked = new Set<number>();
  const recheckSnap = await db
    .collection(COLLECTIONS.posts)
    .where("status", "==", "publishing")
    .limit(20)
    .get();
  for (const docSnap of recheckSnap.docs) {
    const p = docSnap.data() as PostDoc;
    const targets = await targetsOfPost(db, p.id);
    if (
      !targets.some(
        (t) =>
          t.platform === "facebook" &&
          t.status === "publishing" &&
          t.facebookVideoId,
      )
    ) {
      continue;
    }
    await dispatchPublish(db, p.id, env);
    rechecked.add(p.id);
    dispatched++;
  }
  const stuckSnap = await db
    .collection(COLLECTIONS.posts)
    .where("status", "==", "publishing")
    .limit(20)
    .get();
  for (const docSnap of stuckSnap.docs) {
    const p = docSnap.data() as PostDoc;
    if (rechecked.has(p.id)) continue;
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
