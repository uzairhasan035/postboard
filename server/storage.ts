// Media storage for the standalone Cloudflare deployment: Cloudflare R2.
//
// Uploads (profile pictures, channel DPs, post media, library files) are
// stored in the R2 bucket bound as MEDIA_BUCKET (see wrangler.toml) and
// served back by this same site under /media/<key> (functions/media/).
// The stored reference is that site-relative path — exactly the
// "blob key + URL in one" contract the original used — so no other code
// needs to know the bytes live in R2. The seeded library videos are NOT
// in R2: they are static files in client/public/library/, served by
// Cloudflare Pages directly.
import type { PostBoardEnv } from "./cf-env";

export async function putMedia(
  env: PostBoardEnv,
  bytes: Uint8Array,
  mimeType: string,
): Promise<{ blobKey: string; url: string }> {
  const bucket = env.MEDIA_BUCKET;
  if (!bucket) {
    throw new Error(
      "Media uploads are not set up in this copy yet — create the R2 bucket and bind it as MEDIA_BUCKET (see README), then try again.",
    );
  }
  const key = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  await bucket.put(key, bytes, { httpMetadata: { contentType: mimeType } });
  const path = `/media/${key}`;
  return { blobKey: path, url: path };
}
