// The single RPC endpoint the client talks to: POST { action, args } and
// get back { result } or { error }. Mirrors the Muse action contract.
// This is a Cloudflare Pages Function — a Worker that runs on every
// POST /api/actions request to the Pages site.
import type { PagesFunction } from "@cloudflare/workers-types";
import { runAction } from "../../server/actions";
import type { PostBoardEnv } from "../../server/cf-env";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const onRequestPost: PagesFunction<PostBoardEnv> = async ({
  request,
  env,
}) => {
  let body: { action?: unknown; args?: unknown };
  try {
    body = (await request.json()) as { action?: unknown; args?: unknown };
  } catch {
    return json({ error: "That request was not valid JSON." }, 400);
  }
  const action = typeof body.action === "string" ? body.action : "";
  if (!action) return json({ error: "Missing action." }, 400);
  try {
    // Media uploads arrive as base64 in the request body (same as the
    // Muse original). Cloudflare's free plan caps request bodies, so
    // very large uploads can be refused by the platform before this
    // code runs — the README notes the limit honestly.
    const result = await runAction(action, body.args ?? {}, env);
    return json({ result });
  } catch (e) {
    const message =
      e instanceof Error
        ? e.message
        : "Something went wrong. Please try again.";
    return json({ error: message }, 400);
  }
};
