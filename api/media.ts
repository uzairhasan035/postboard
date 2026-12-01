// GET|HEAD /api/media?u=<blob URL> — same-origin proxy serving stored media.
//
// The Blob store is private, so a browser cannot load a stored blob URL
// directly. The client therefore never sees raw blob URLs: every media
// reference the API returns goes through this endpoint instead (see
// blobUrl in server/actions.ts). This handler fetches the object from
// Blob with the store token and streams it back, so <img> and <video>
// previews work exactly as they did with public URLs. The `u` value
// must be a Vercel Blob URL — anything else is rejected — and the
// object key itself is an unguessable random path, which is what keeps
// a proxied URL private to whoever holds it. Range requests are passed
// through so video previews can seek.
import { Readable } from "node:stream";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { envFromProcess } from "../server/env.js";
import { isBlobUrl } from "../server/storage.js";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  const raw = req.query.u;
  const target = typeof raw === "string" ? raw : "";
  if (!target || !isBlobUrl(target)) {
    res.status(400).json({ error: "A Vercel Blob URL is required." });
    return;
  }
  const token = (envFromProcess().BLOB_READ_WRITE_TOKEN ?? "").trim();
  if (!token) {
    res.status(500).json({
      error:
        "Media storage is not configured. Connect a Blob store to the Vercel project so BLOB_READ_WRITE_TOKEN is set (see README).",
    });
    return;
  }
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(typeof req.headers.range === "string"
          ? { range: req.headers.range }
          : {}),
      },
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    res.status(502).json({ error: "The media file could not be loaded." });
    return;
  }
  if (!upstream.ok) {
    res
      .status(upstream.status === 404 ? 404 : 502)
      .json({ error: "The media file could not be loaded." });
    return;
  }
  const contentType = upstream.headers.get("content-type");
  if (contentType) res.setHeader("content-type", contentType);
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) res.setHeader("content-length", contentLength);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) res.setHeader("content-range", contentRange);
  const acceptRanges = upstream.headers.get("accept-ranges");
  if (acceptRanges) res.setHeader("accept-ranges", acceptRanges);
  // Private to the holder of the URL; never let a shared cache serve it.
  res.setHeader("cache-control", "private, max-age=3600");
  res.status(upstream.status);
  if (req.method === "HEAD" || !upstream.body) {
    res.end();
    return;
  }
  Readable.fromWeb(
    upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0],
  ).pipe(res);
}
