// Media storage for the standalone Vercel deployment: Vercel Blob.
//
// The project's Blob store ("postboard-media") is configured for PRIVATE
// access, so uploads must use `access: "private"` — requesting public
// access on this store fails the upload outright with
// "Vercel Blob: Cannot use public access on a private store."
// Private blobs are never served by their raw URL: the browser loads them
// through the same-origin proxy at /api/media (see api/media.ts), which
// fetches the object with the store token, and server-side publishing
// fetches them with the same token (see fetchBlob). The stored blob key
// stays the raw blob URL, exactly the "blob key + URL in one" contract
// the original used. The token comes from the BLOB_READ_WRITE_TOKEN
// environment variable, which Vercel sets automatically when a Blob
// store is connected to the project. The seeded library videos are NOT
// in Blob: they are static files in client/public/library/, served by
// Vercel directly.
import { put } from "@vercel/blob";
import type { PostBoardEnv } from "./env.js";
import { siteOrigin } from "./env.js";

/** True when the URL points at a Vercel Blob object (public or private). */
export function isBlobUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      u.hostname.endsWith(".blob.vercel-storage.com")
    );
  } catch {
    return false;
  }
}

/**
 * Same-origin URL that serves a stored blob to the browser (see
 * api/media.ts). The raw blob URL must never be handed to the browser:
 * the store is private, so it would not load.
 */
export function mediaProxyUrl(blobUrl: string): string {
  return `/api/media?u=${encodeURIComponent(blobUrl)}`;
}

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
    access: "private",
    contentType: mimeType,
    token,
  });
  return { blobKey: blob.url, url: blob.url };
}

/**
 * Fetches a URL the server needs the bytes of (a stored media file for a
 * YouTube upload, a custom thumbnail). Blob URLs are fetched with the
 * store token, which is what makes a private blob readable server-side;
 * any other URL is fetched exactly as given.
 */
export async function fetchBlob(
  url: string,
  env: PostBoardEnv,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  const token = (env.BLOB_READ_WRITE_TOKEN ?? "").trim();
  if (token && isBlobUrl(url)) {
    headers.set("authorization", `Bearer ${token}`);
  }
  return fetch(url, { ...init, headers });
}

/**
 * Fetches a post's media reference, whatever form it is stored in.
 * Uploaded media is a full https:// Blob URL (see fetchBlob); a seeded
 * library video is a site-relative path such as
 * "/library/01%20-%20What%20happens%20….mp4" — the file is a static
 * asset deployed with the site, so it is fetched over HTTPS from the
 * site's own public origin (see siteOrigin). `new URL` keeps the
 * already-encoded segments (%20, %27) as they are and encodes any raw
 * spaces, so both stored forms resolve to the same file.
 */
export async function fetchMedia(
  ref: string,
  env: PostBoardEnv,
  init?: RequestInit,
): Promise<Response> {
  if (ref.startsWith("/")) {
    const url = new URL(ref, siteOrigin(env)).toString();
    return fetch(url, init);
  }
  return fetchBlob(ref, env, init);
}
