// Publishing in the standalone deployment.
//
// In the Muse original, publishing is carried out by the user's own Muse
// agent, which holds the connected social accounts and reports a real
// per-channel result back. A standalone Vercel deployment has no such
// agent and holds no platform credentials, so there is no honest way for
// it to claim a post went live. Following the original's own rule — only
// mark a target "published" if the post is genuinely live, otherwise mark
// it "failed" with a short honest reason — a dispatch here settles every
// active target as failed with the reason below. The queue, scheduling,
// Next Available slots and the 15-minute auto-publisher all behave exactly
// as in the original; only the final hand-off to the platforms differs,
// and the README says so plainly.
import { Timestamp, toDate, type Db } from "./db.js";
import {
  COLLECTIONS,
  type PostDoc,
  type PostTargetDoc,
} from "./schema.js";

export const NO_PUBLISHER_REASON =
  "Not posted: this standalone copy has no connected publishing agent. In the Muse version of PostBoard, your Muse agent posts through your connected accounts; this Vercel copy holds no platform logins, so it cannot post for real.";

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

/**
 * Dispatches one post that is already flipped to "publishing". With no
 * publishing agent available, every active target is settled honestly as
 * failed (see the note at the top of this file).
 */
export async function dispatchPublish(db: Db, postId: number): Promise<void> {
  const targets = await targetsOfPost(db, postId);
  const active = targets.filter(
    (t) => t.status === "publishing" || t.status === "pending",
  );
  if (active.length === 0) return;
  for (const t of active) {
    await db
      .collection(COLLECTIONS.postTargets)
      .doc(String(t.id))
      .update({ status: "failed", error: NO_PUBLISHER_REASON, publishedAt: null });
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
export async function publishDuePosts(db: Db): Promise<{ dispatched: number }> {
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
    await dispatchPublish(db, p.id);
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
    await dispatchPublish(db, p.id);
    dispatched++;
  }
  return { dispatched };
}
