// GET /api/oauth/callback — the return address every platform's
// developer app is configured with (see the Connect dialog's setup
// steps). The platform sends the browser here with ?code=…&state=…
// after the user approves PostBoard (or ?error=… when they don't).
// The exchange happens on the server: the code is swapped for tokens,
// the account's real name and picture are read from the platform, the
// tokens are stored, and only then is the channel marked Connected.
// The browser is then sent back to the app with a plain result flag
// (?connected=<platform> or ?connect_error=<message>) that the app
// shows as a notice — no tokens ever touch the browser.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDb } from "../../server/db.js";
import { envFromProcess } from "../../server/env.js";
import { PLATFORM_LABELS, completeOAuth } from "../../server/oauth.js";

function back(res: VercelResponse, query: string): void {
  res.statusCode = 302;
  res.setHeader("Location", `/${query}`);
  res.end();
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const error = typeof req.query.error === "string" ? req.query.error : "";
  if (error) {
    back(
      res,
      `?connect_error=${encodeURIComponent(`The platform sign-in didn't finish (${error}). Nothing was connected — open Connect and try again.`)}`,
    );
    return;
  }
  if (!code || !state) {
    back(
      res,
      `?connect_error=${encodeURIComponent("That sign-in return was missing its code. Start the connection again from the Channels page.")}`,
    );
    return;
  }
  try {
    const env = envFromProcess();
    const { platform } = await completeOAuth(getDb(env), env, { code, state });
    back(res, `?connected=${encodeURIComponent(PLATFORM_LABELS[platform])}`);
  } catch (e) {
    const message =
      e instanceof Error
        ? e.message
        : "That sign-in couldn't be completed. Open Connect and try again.";
    back(res, `?connect_error=${encodeURIComponent(message)}`);
  }
}
