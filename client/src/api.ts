// Typed RPC client for the standalone deployment. Same contract as the
// Muse original: every call POSTs { action, args } to /api/actions and
// resolves with the action's typed response; a failed action rejects with
// an Error carrying the server's plain-words message.
//
// The device session token (from Sign in with Google) is kept in
// localStorage and attached to every call automatically, exactly like the
// original, so the server can scope all data to the signed-in account.

import type { Actions } from "./lib/actionTypes";

export const SESSION_TOKEN_KEY = "postboard-session-token";

export function readSessionToken(): string | null {
  try {
    return window.localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeSessionToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(SESSION_TOKEN_KEY, token);
    else window.localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // storage unavailable — the session just won't persist on this device
  }
}

async function callAction(
  action: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const token = readSessionToken();
  const merged =
    args && typeof args === "object" && !("sessionToken" in args)
      ? { ...args, sessionToken: token }
      : args;
  const res = await fetch("/api/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args: merged }),
  });
  const data = (await res.json().catch(() => null)) as
    | { result?: unknown; error?: string }
    | null;
  if (!res.ok || !data || typeof data !== "object" || "error" in data && data.error) {
    throw new Error(
      (data && typeof data.error === "string" && data.error) ||
        "Something went wrong. Please try again.",
    );
  }
  return data.result;
}

export const api = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      return (args: Record<string, unknown> = {}) => callAction(prop, args);
    },
  },
) as unknown as Actions;

export type ApiResponse<T, K extends keyof T> = T[K] extends (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: any,
) => Promise<infer R>
  ? R
  : never;
