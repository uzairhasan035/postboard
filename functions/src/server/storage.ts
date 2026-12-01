// Media storage for the standalone Firebase deployment: Firebase
// Storage (the project's default bucket — free Spark-plan quota).
//
// Uploads (profile pictures, channel DPs, post media, library files) are
// stored in the bucket under "uploads/…" and served back by this same
// site under /media/<key> (the `media` Cloud Function, wired to
// /media/** in firebase.json) — so the bucket itself never needs public
// access or open storage rules. The stored reference is that
// site-relative path — exactly the "blob key + URL in one" contract the
// original used — so no other code needs to know the bytes live in
// Firebase Storage. The seeded library videos are NOT in Storage: they
// are static files in client/public/library/, served by Firebase
// Hosting directly.
import { getBucket } from "./db";
import type { PostBoardEnv } from "./fb-env";

export async function putMedia(
  env: PostBoardEnv,
  bytes: Uint8Array,
  mimeType: string,
): Promise<{ blobKey: string; url: string }> {
  const key = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const file = getBucket(env).file(key);
  await file.save(Buffer.from(bytes), {
    contentType: mimeType,
    resumable: false,
    metadata: { cacheControl: "public, max-age=31536000, immutable" },
  });
  const path = `/media/${key}`;
  return { blobKey: path, url: path };
}

/** Reads one uploaded object back for the /media/… function; null when absent. */
export async function readMedia(
  env: PostBoardEnv,
  key: string,
): Promise<{ data: Buffer; contentType: string } | null> {
  const file = getBucket(env).file(key);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [metadata] = await file.getMetadata();
  const [data] = await file.download();
  return {
    data,
    contentType: metadata.contentType ?? "application/octet-stream",
  };
}
