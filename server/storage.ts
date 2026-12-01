// Media storage for the standalone Vercel deployment: Vercel Blob.
//
// Uploads (profile pictures, channel DPs, post media, library files) are
// stored in the project's Vercel Blob store and served from Blob's
// public URLs — the returned URL is stored as the media reference,
// exactly the "blob key + URL in one" contract the original used, so no
// other code needs to know where the bytes live. The token comes from
// the BLOB_READ_WRITE_TOKEN environment variable, which Vercel sets
// automatically when a Blob store is connected to the project. The
// seeded library videos are NOT in Blob: they are static files in
// client/public/library/, served by Vercel directly.
import { put } from "@vercel/blob";
import type { PostBoardEnv } from "./env.js";

export async function putMedia(
  env: PostBoardEnv,
  bytes: Uint8Array,
  mimeType: string,
): Promise<{ blobKey: string; url: string }> {
  const token = (env.BLOB_READ_WRITE_TOKEN ?? "").trim();
  if (!token) {
    throw new Error(
      "Media uploads are not configured. Connect a Blob store to the Vercel project so BLOB_READ_WRITE_TOKEN is set (see README).",
    );
  }
  const key = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const blob = await put(key, Buffer.from(bytes), {
    access: "public",
    contentType: mimeType,
    token,
  });
  return { blobKey: blob.url, url: blob.url };
}
