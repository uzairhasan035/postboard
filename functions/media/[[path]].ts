// Serves media uploads back from Cloudflare R2: GET /media/<key> reads
// the object stored under <key> in the MEDIA_BUCKET bucket (uploads live
// under "uploads/…", written by server/storage.ts) and streams it with
// its stored content type. Keys are unguessable timestamp+random names,
// the same exposure model as the previous edition's public blob URLs.
// This is a Cloudflare Pages Function (a Worker).
import type { PagesFunction } from "@cloudflare/workers-types";
import type { PostBoardEnv } from "../../server/cf-env";

export const onRequestGet: PagesFunction<PostBoardEnv, "path"> = async ({
  env,
  params,
}) => {
  const bucket = env.MEDIA_BUCKET;
  if (!bucket) {
    return new Response("Media storage is not configured.", {
      status: 501,
    });
  }
  const segments = Array.isArray(params.path)
    ? params.path
    : [String(params.path)];
  const key = segments
    .map((s) => decodeURIComponent(String(s)))
    .join("/");
  if (!key || key.includes("..")) {
    return new Response("Not found.", { status: 404 });
  }
  const obj = await bucket.get(key);
  if (!obj) return new Response("Not found.", { status: 404 });
  const headers = new Headers();
  headers.set(
    "content-type",
    obj.httpMetadata?.contentType ?? "application/octet-stream",
  );
  headers.set("cache-control", "public, max-age=31536000, immutable");
  headers.set("content-length", String(obj.size));
  return new Response(obj.body, { headers });
};
