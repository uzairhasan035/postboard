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
import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "./db";
import * as schema from "./schema";

export const NO_PUBLISHER_REASON =
  "Not posted: this standalone copy has no connected publishing agent. In the Muse version of PostBoard, your Muse agent posts through your connected accounts; this Vercel copy holds no platform logins, so it cannot post for real.";

/** Settles a post from its targets' states, same rule as the original. */
export async function settlePost(db: Db, postId: number): Promise<void> {
  const targets = await db
    .select()
    .from(schema.postTargets)
    .where(eq(schema.postTargets.postId, postId));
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
      .update(schema.posts)
      .set({
        status,
        publishedAt: publishedCount > 0 ? now : null,
        updatedAt: now,
      })
      .where(eq(schema.posts.id, postId));
  }
}

/**
 * Dispatches one post that is already flipped to "publishing". With no
 * publishing agent available, every active target is settled honestly as
 * failed (see the note at the top of this file).
 */
export async function dispatchPublish(db: Db, postId: number): Promise<void> {
  const targets = await db
    .select()
    .from(schema.postTargets)
    .where(eq(schema.postTargets.postId, postId))
    .orderBy(asc(schema.postTargets.id));
  const active = targets.filter(
    (t) => t.status === "publishing" || t.status === "pending",
  );
  if (active.length === 0) return;
  for (const t of active) {
    await db
      .update(schema.postTargets)
      .set({ status: "failed", error: NO_PUBLISHER_REASON, publishedAt: null })
      .where(eq(schema.postTargets.id, t.id));
  }
  await settlePost(db, postId);
}

/**
 * The 15-minute auto-publisher (Vercel Cron → /api/cron/publish-due):
 * publishes every queued or scheduled post whose time has arrived, and
 * re-sends posts stuck in "publishing" for over 30 minutes. Same logic as
 * the original's publishDuePosts action.
 */
export async function publishDuePosts(db: Db): Promise<{ dispatched: number }> {
  const now = new Date();
  let dispatched = 0;
  const due = await db
    .select()
    .from(schema.posts)
    .where(inArray(schema.posts.status, ["queued", "scheduled"]))
    .orderBy(asc(schema.posts.scheduledAt))
    .limit(50);
  for (const p of due) {
    if (!p.scheduledAt || p.scheduledAt.getTime() > now.getTime()) continue;
    const targets = await db
      .select()
      .from(schema.postTargets)
      .where(eq(schema.postTargets.postId, p.id));
    let any = false;
    for (const t of targets) {
      if (t.status === "pending" || t.status === "failed") {
        await db
          .update(schema.postTargets)
          .set({ status: "publishing", error: null })
          .where(eq(schema.postTargets.id, t.id));
        any = true;
      }
    }
    if (!any) continue;
    await db
      .update(schema.posts)
      .set({ status: "publishing", updatedAt: now })
      .where(eq(schema.posts.id, p.id));
    await dispatchPublish(db, p.id);
    dispatched++;
  }
  const stuck = await db
    .select()
    .from(schema.posts)
    .where(eq(schema.posts.status, "publishing"))
    .limit(20);
  for (const p of stuck) {
    if (now.getTime() - p.updatedAt.getTime() < 30 * 60_000) continue;
    const targets = await db
      .select()
      .from(schema.postTargets)
      .where(eq(schema.postTargets.postId, p.id));
    if (!targets.some((t) => t.status === "publishing")) continue;
    await db
      .update(schema.posts)
      .set({ updatedAt: now })
      .where(eq(schema.posts.id, p.id));
    await dispatchPublish(db, p.id);
    dispatched++;
  }
  return { dispatched };
}
