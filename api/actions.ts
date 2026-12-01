// The single RPC endpoint the client talks to: POST { action, args } and
// get back { result } or { error }. Mirrors the Muse action contract.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { runAction } from "../server/actions";

export const config = {
  // Media uploads arrive as base64 in the request body (same as the Muse
  // original, up to ~140 MB of base64) — allow large bodies.
  api: { bodyParser: { sizeLimit: "150mb" } },
  maxDuration: 300,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  const body = (req.body ?? {}) as { action?: unknown; args?: unknown };
  const action = typeof body.action === "string" ? body.action : "";
  if (!action) {
    res.status(400).json({ error: "Missing action." });
    return;
  }
  try {
    const result = await runAction(action, body.args ?? {});
    res.status(200).json({ result });
  } catch (e) {
    const message =
      e instanceof Error ? e.message : "Something went wrong. Please try again.";
    res.status(400).json({ error: message });
  }
}
