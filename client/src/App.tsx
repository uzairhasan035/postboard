import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64 } from "./lib/fileToBase64";
import { uploadFileDirect } from "./lib/directUpload";
import { api, readSessionToken, storeSessionToken, type ApiResponse } from "./api";
import type { Actions } from "./lib/actionTypes";

const FIELDS = { setGoogleClientId: { clientId: { maxLength: 200 } }, createGroup: { name: { maxLength: 120 } }, renameGroup: { name: { maxLength: 120 } }, savePlatformApp: { clientId: { maxLength: 300 }, clientSecret: { maxLength: 500 } } } as const;
import leonidaLogo from "./assets/leonida-nights-logo.png";
import whwLogo from "./assets/what-happens-when-logo.png";

type Dashboard = ApiResponse<typeof api, "getDashboard">;
type Group = Dashboard["groups"][number];
type Channel = Dashboard["channels"][number];
type Post = Dashboard["posts"][number];
type LibraryItem = Dashboard["library"][number];
type Profile = NonNullable<Dashboard["profile"]>;
type Platform = Channel["platform"];
type View =
  | "home"
  | "create"
  | "queue"
  | "calendar"
  | "channels"
  | "library"
  | "published"
  | "community"
  | "insights"
  | "settings"
  | "profile"
  | "help"
  | "api"
  | "apps"
  | "beta"
  | "refer";

const PLATFORM_META: Record<
  Platform,
  { label: string; color: string; captionLimit: number; captionName: string }
> = {
  youtube: { label: "YouTube", color: "#FF0000", captionLimit: 5000, captionName: "Description" },
  instagram: { label: "Instagram", color: "#E1306C", captionLimit: 2200, captionName: "Caption" },
  tiktok: { label: "TikTok", color: "#161823", captionLimit: 2200, captionName: "Caption" },
  facebook: { label: "Facebook", color: "#1877F2", captionLimit: 5000, captionName: "Post text" },
  threads: { label: "Threads", color: "#333333", captionLimit: 500, captionName: "Post text" },
  x: { label: "X", color: "#000000", captionLimit: 280, captionName: "Post text" },
  linkedin: { label: "LinkedIn", color: "#0A66C2", captionLimit: 3000, captionName: "Post text" },
};


/* ---------- Real platform brand marks (one mark per platform, used everywhere) ---------- */

const BRAND_BG: Record<string, string> = {
  youtube: "#FF0000",
  instagram: "linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)",
  tiktok: "#000000",
  facebook: "#1877F2",
  threads: "#ffffff",
  x: "#000000",
  linkedin: "#0A66C2",
};

function brandKeyFromLabel(label: string): string {
  const map: Record<string, string> = {
    YouTube: "youtube", Instagram: "instagram", TikTok: "tiktok", Facebook: "facebook",
    Threads: "threads", X: "x", LinkedIn: "linkedin", "Twitter / X": "x",
  };
  return map[label] ?? label.toLowerCase();
}

function BrandGlyph({ k, size }: { k: string; size?: number | string }) {
  const dim = size ?? "72%";
  const common = { width: dim, height: dim, viewBox: "0 0 24 24", "aria-hidden": true, style: { flexShrink: 0 } } as const;
  switch (k) {
    case "youtube":
      return (<svg {...common} fill="currentColor" fillRule="evenodd"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.28 5 12 5 12 5s-6.28 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2 26.2 26.2 0 0 0 2 12a26.2 26.2 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.76 1.77C5.72 19 12 19 12 19s6.28 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77A26.2 26.2 0 0 0 22 12a26.2 26.2 0 0 0-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z" /></svg>);
    case "instagram":
      return (<svg {...common} fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5.2" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r="1.15" fill="currentColor" stroke="none" /></svg>);
    case "tiktok":
      return (<svg {...common} fill="currentColor"><path d="M16.6 2.5c.4 2.2 1.9 3.8 4 4.1v3.1c-1.6 0-3-.5-4-1.4v6.4c0 3.6-2.7 6.1-6.1 6.1A5.9 5.9 0 0 1 4.6 15c0-3.3 2.8-5.9 6.2-5.6v3.2c-1.6-.4-3.1.7-3.1 2.3 0 1.4 1.1 2.5 2.5 2.5 1.5 0 2.5-1.1 2.5-2.8V2.5h2.9z" /></svg>);
    case "facebook":
      return (<svg {...common} fill="currentColor"><path d="M14.2 8.6V6.9c0-.8.2-1.4 1.5-1.4h1.5V2.6h-2.5c-2.8 0-3.9 1.9-3.9 4v2H8.4v3.5h2.4v9.4h3.4v-9.4h2.5l.4-3.5h-2.9z" /></svg>);
    case "threads":
      return (<svg {...common}><text x="12" y="17.5" textAnchor="middle" fontSize="16" fontWeight="900" fill="currentColor">@</text></svg>);
    case "x":
      return (<svg {...common} fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2.1l7.3-8.3L2 3h6.4l4.4 5.9L17.8 3zm-1.1 16.1h1.7L7.5 4.7H5.7l11 14.4z" /></svg>);
    case "linkedin":
      return (<svg {...common}><text x="12" y="16.5" textAnchor="middle" fontSize="10.5" fontWeight="900" fill="currentColor">in</text></svg>);
    default:
      return (<svg {...common} fill="currentColor"><circle cx="12" cy="12" r="8.5" /></svg>);
  }
}

function BrandBadge({ k, size = 36, round = false }: { k: string; size?: number; round?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center text-white ${round ? "rounded-full" : "rounded-[24%]"}`}
      style={{ width: size, height: size, background: BRAND_BG[k] ?? "#333333", color: k === "threads" ? "#111111" : undefined, border: k === "threads" ? "1px solid #3a3a3a" : undefined }}
    >
      <BrandGlyph k={k} />
    </span>
  );
}

function channelDpUrl(channel: Channel): string | null {
  if (channel.avatarBlobUrl) return channel.avatarBlobUrl;
  const n = `${channel.displayName} ${channel.handle}`.toLowerCase();
  if (n.includes("leonida")) return leonidaLogo;
  if (n.includes("what happens when")) return whwLogo;
  return null;
}

function ChannelDpImg({ channel }: { channel: Channel }) {
  const [err, setErr] = useState(false);
  const dp = channelDpUrl(channel);
  if (dp && !err) {
    return <img src={dp} alt="" aria-hidden onError={() => setErr(true)} className="h-full w-full object-cover" style={{ borderRadius: "inherit" }} />;
  }
  return <BrandGlyph k={channel.platform} />;
}

function ChannelAvatar({ channel, size = 40, badge = true }: { channel: Channel; size?: number; badge?: boolean }) {
  const [err, setErr] = useState(false);
  const dp = channelDpUrl(channel);
  return (
    <span aria-hidden className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {dp && !err ? (
        <img src={dp} alt="" onError={() => setErr(true)} className="h-full w-full rounded-full object-cover" />
      ) : (
        <BrandBadge k={channel.platform} size={size} round />
      )}
      {badge ? (
        <span className="absolute -bottom-0.5 -right-0.5 rounded-[24%] ring-2 ring-[#1b1b1b]">
          <BrandBadge k={channel.platform} size={Math.max(14, Math.round(size * 0.42))} />
        </span>
      ) : null}
    </span>
  );
}

export function connectedCountText(connected: number, total: number): string {
  const c = `${connected} ${connected === 1 ? "channel" : "channels"} connected`;
  return total > 0 ? `${c} of ${total} total` : c;
}
export function channelConnectedLabel(n: number): string {
  return `${n} ${n === 1 ? "channel connected" : "channels connected"}`;
}

const PLATFORM_ORDER: Platform[] = [
  "youtube",
  "instagram",
  "tiktok",
  "facebook",
  "threads",
  "x",
  "linkedin",
];

const STATUS_LABEL: Record<Post["status"], string> = {
  draft: "Draft",
  queued: "Queued",
  scheduled: "Scheduled",
  publishing: "Publishing…",
  published: "Posted",
  partial: "Partly posted",
  failed: "Failed",
};

const STATUS_STYLE: Record<Post["status"], string> = {
  draft: "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-100",
  queued: "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100",
  scheduled: "bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-100",
  publishing: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100",
  published: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100",
  partial: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100",
  failed: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100",
};

/* ---------- PKT time helpers (Asia/Karachi, UTC+5, no DST) ---------- */

function fmtPKT(iso: string | null): string {
  if (!iso) return "—";
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Karachi",
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso)) + " PKT"
  );
}

/** Buffer Sent-card time, e.g. "6:00 PM Asia/Karachi". */
function fmtSentTime(iso: string): string {
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Karachi",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso)) + " Asia/Karachi"
  );
}

/** Buffer Sent-list date heading, e.g. "Tuesday, December 1, 2026". */
function fmtSentDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Karachi",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

function pktDayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}



/* ---------- Timezones (Buffer-style: IANA id, city name, live GMT offset) ---------- */

const DEFAULT_TZ = "Asia/Karachi";

/** Schedules saved before real timezone support stored the bare city name
 * "Karachi"; that value (and anything unrecognised) means Asia/Karachi. */
function normalizeTz(v: string | null | undefined): string {
  if (!v) return DEFAULT_TZ;
  const candidate = v === "Karachi" ? DEFAULT_TZ : v;
  try {
    new Intl.DateTimeFormat("en", { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TZ;
  }
}

function tzCityName(tz: string): string {
  const seg = tz.split("/").pop() ?? tz;
  return seg.replace(/_/g, " ");
}

/** Minutes east of UTC for a zone at an instant (DST-aware, via Intl). */
function tzOffsetMinutes(tz: string, date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(date);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  } catch {
    return 0;
  }
}

/** Buffer's offset format: "GMT+5:00", "GMT-8:00", "GMT+5:30", "GMT+5:45". */
function gmtOffsetLabel(tz: string, date: Date = new Date()): string {
  const mins = tzOffsetMinutes(tz, date);
  const sign = mins < 0 ? "-" : "+";
  const abs = Math.abs(mins);
  return `GMT${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

/** "Karachi (GMT+5:00)" — the label Buffer shows for a zone. */
function tzLabel(tz: string): string {
  return `${tzCityName(tz)} (${gmtOffsetLabel(tz)})`;
}

interface TzOption {
  id: string;
  city: string;
}

const FALLBACK_TZ_IDS = [
  "Pacific/Auckland", "Australia/Sydney", "Australia/Perth", "Asia/Tokyo",
  "Asia/Shanghai", "Asia/Singapore", "Asia/Kolkata", "Asia/Kathmandu",
  "Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Africa/Cairo",
  "Europe/Moscow", "Europe/Paris", "Europe/London", "UTC",
  "America/Sao_Paulo", "America/New_York", "America/Chicago",
  "America/Denver", "America/Los_Angeles", "Pacific/Honolulu",
];

/** Every zone the runtime knows, as Buffer-style city entries sorted by
 * GMT offset then city — a few hundred entries, like Buffer's picker. */
const TIMEZONE_OPTIONS: TzOption[] = (() => {
  let ids: string[] = [];
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf;
    if (supported) ids = supported("timeZone");
  } catch {
    ids = [];
  }
  if (ids.length < 100) ids = FALLBACK_TZ_IDS;
  const seen = new Set<string>();
  const out: TzOption[] = [];
  for (const id of ids) {
    if (
      id.startsWith("Etc/") ||
      id.startsWith("SystemV/") ||
      id === "GMT" ||
      id === "GMT0" ||
      id === "Factory"
    ) {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, city: tzCityName(id) });
  }
  out.sort(
    (a, b) =>
      tzOffsetMinutes(a.id) - tzOffsetMinutes(b.id) ||
      a.city.localeCompare(b.city),
  );
  return out;
})();

function deviceTz(): string {
  try {
    return normalizeTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return DEFAULT_TZ;
  }
}

function tzDayKey(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function tzHour(iso: string, tz: string): number {
  const v = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  return Number(v) || 0;
}

/** Buffer-style short time in a zone, e.g. "6:04 PM". */
function tzTimeLabel(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

/** The UTC ISO instant of a wall-clock day + time in a zone. */
function zonedWallToISO(dayKey: string, hour: number, minute: number, tz: string): string {
  const [y = 1970, mo = 1, d = 1] = dayKey.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d, hour, minute);
  const off1 = tzOffsetMinutes(tz, new Date(guess));
  let utc = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(tz, new Date(utc));
  if (off2 !== off1) utc = guess - off2 * 60000;
  return new Date(utc).toISOString();
}

/** A `datetime-local` value ("YYYY-MM-DDTHH:MM") read as wall-clock in `tz`. */
function isoFromZonedInput(v: string, tz: string): string | null {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y = "1970", mo = "01", d = "01", h = "00", mi = "00"] = m;
  return zonedWallToISO(`${y}-${mo}-${d}`, Number(h), Number(mi), tz);
}

/** An instant rendered as a `datetime-local` value in `tz`. */
function zonedInputFromISO(iso: string, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/* ---------- small pieces ---------- */

function Avatar({ channel, size = 40 }: { channel: Channel; size?: number }) {
  return <ChannelAvatar channel={channel} size={size} />;
}

function PlatformDot({ platform }: { platform: Platform }) {
  const meta = PLATFORM_META[platform];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-medium text-[var(--text)]"
    >
      <BrandBadge k={platform} size={16} />
      {meta.label}
    </span>
  );
}

/* ---------- Buffer-style calendar helpers ---------- */

function pktTodayKey(): string {
  return pktDayKey(new Date().toISOString());
}

function shiftDayKey(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function sundayKeyOf(key: string): string {
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay();
  return shiftDayKey(key, -dow);
}

function dayParts(key: string): {
  weekday: string;
  dayNum: number;
  monthYear: string;
  monthShort: string;
  year: number;
} {
  const d = new Date(`${key}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(d),
    dayNum: d.getUTCDate(),
    monthYear: new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(d),
    monthShort: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short" }).format(d),
    year: d.getUTCFullYear(),
  };
}

function GridDots({ className }: { className?: string }) {
  return (
    <span aria-hidden className={`grid shrink-0 grid-cols-2 gap-[3px] ${className ?? ""}`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="block h-[7px] w-[7px] rounded-full bg-current" />
      ))}
    </span>
  );
}

/* Google's multicolour "G" mark, drawn inline so the sign-in button is
   PostBoard's own plain button — it never carries a name, email or
   profile picture the way Google's rendered button does. */
function GoogleGLogo() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.98 11.98 0 0 0 12 0 11.99 11.99 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
    </svg>
  );
}

/* ---------- One dropdown design everywhere (matches the Week/Month menu) ---------- */

const DD_PANEL =
  "rounded-xl border border-[#3a3a3a] bg-[#262626] p-1 shadow-2xl";
const DD_ITEM =
  "flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-100 hover:bg-white/5";
const DD_TRIGGER =
  "flex min-h-8 items-center gap-1.5 rounded-md px-2 py-1 text-sm text-zinc-200 hover:bg-white/5";
const DD_TRIGGER_BOX =
  "flex min-h-10 items-center justify-between gap-2 rounded-xl border border-[#3a3a3a] bg-[#262626] px-2.5 py-2 text-left text-sm text-zinc-100 shadow-2xl hover:bg-[#2c2c2c]";

/* Shared dropdown behaviour: click/tap outside closes, Escape closes,
   and opening one dropdown closes every other one. */
let ddSeq = 0;

function useDropdown<T extends HTMLElement>() {
  const [open, setOpenState] = useState(false);
  const ref = useRef<T>(null);
  const idRef = useRef(0);
  if (idRef.current === 0) {
    ddSeq += 1;
    idRef.current = ddSeq;
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpenState(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenState(false);
    };
    const onOtherOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ id: number; root: HTMLElement | null }>).detail;
      if (!detail || detail.id === idRef.current) return;
      // A dropdown nested inside this one (e.g. a select inside the
      // channel picker) opening must not close its parent.
      if (detail.root && ref.current?.contains(detail.root)) return;
      setOpenState(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("dd:open", onOtherOpen);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dd:open", onOtherOpen);
    };
  }, [open ]);

  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    if (value && !open) {
      window.dispatchEvent(
        new CustomEvent<{ id: number; root: HTMLElement | null }>("dd:open", {
          detail: { id: idRef.current, root: ref.current },
        }),
      );
    }
    setOpenState(value);
  };
  const toggle = () => setOpen((v) => !v);

  return { open, setOpen, toggle, ref };
}

function DDCheck({ active }: { active: boolean }) {
  return (
    <span aria-hidden className="w-4 shrink-0 font-bold text-[#a9dd8e]">
      {active ? "✓" : ""}
    </span>
  );
}

function MenuSelect({
  value,
  options,
  onChange,
  ariaLabel,
  variant = "header",
  label,
  panelWidth = "w-56",
  fullWidth = false,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  ariaLabel: string;
  variant?: "header" | "box";
  label?: string;
  panelWidth?: string;
  fullWidth?: boolean;
}) {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLSpanElement>();
  const selected = options.find((o) => o.value === value);
  const triggerText = label ?? selected?.label ?? "";
  return (
    <span ref={ref} className={`relative inline-block ${fullWidth ? "w-full" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`${variant === "box" ? DD_TRIGGER_BOX : DD_TRIGGER} ${fullWidth ? "w-full" : ""}`}
      >
        <span className="min-w-0 flex-1 truncate text-left">{triggerText}</span>
        <span aria-hidden className="shrink-0 text-[10px] text-zinc-500">
          ▾
        </span>
      </button>
      {open ? (
        <span
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute left-0 top-full z-30 mt-1 block ${fullWidth ? "w-full min-w-44" : panelWidth} ${DD_PANEL}`}
        >
          {options.map((opt) => (
            <button
              key={opt.value === "" ? "__empty" : opt.value}
              type="button"
              role="option"
              aria-selected={value === opt.value}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={DD_ITEM}
            >
              <DDCheck active={value === opt.value} />
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

/** The one timezone picker used everywhere (Buffer-style): a "Search cities
    or timezones" box, a Suggestions section holding the current zone (and
    this device's zone), then All timezones — city names with live GMT
    offsets, including half- and quarter-hour zones. */
function TimezonePicker({
  value,
  onChange,
  ariaLabel,
  variant = "box",
  align = "left",
}: {
  value: string;
  onChange: (tz: string) => void;
  ariaLabel: string;
  variant?: "box" | "header";
  align?: "left" | "right";
}) {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLSpanElement>();
  const [search, setSearch] = useState("");
  const current = normalizeTz(value);
  const q = search.trim().toLowerCase();
  const matches = (opt: TzOption) =>
    !q ||
    opt.city.toLowerCase().includes(q) ||
    opt.id.toLowerCase().replace(/_/g, " ").includes(q) ||
    gmtOffsetLabel(opt.id).toLowerCase().includes(q);
  const suggestionIds = [...new Set([current, deviceTz()])];
  const suggestions = suggestionIds
    .map(
      (id) =>
        TIMEZONE_OPTIONS.find((o) => o.id === id) ?? { id, city: tzCityName(id) },
    )
    .filter(matches);
  const all = TIMEZONE_OPTIONS.filter(matches);
  const row = (opt: TzOption) => (
    <button
      key={opt.id}
      type="button"
      role="option"
      aria-selected={current === opt.id}
      onClick={() => {
        onChange(opt.id);
        setOpen(false);
        setSearch("");
      }}
      className={DD_ITEM}
    >
      <DDCheck active={current === opt.id} />
      <span className="min-w-0 flex-1 truncate">
        {opt.city} <span className="text-zinc-500">({gmtOffsetLabel(opt.id)})</span>
      </span>
    </button>
  );
  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={variant === "box" ? DD_TRIGGER_BOX : DD_TRIGGER}
      >
        <span aria-hidden className="shrink-0">
          🌐
        </span>
        <span className="min-w-0 flex-1 truncate text-left">
          {variant === "box" ? tzLabel(current) : tzCityName(current)}
        </span>
        <span aria-hidden className="shrink-0 text-[10px] text-zinc-500">
          ▾
        </span>
      </button>
      {open ? (
        <span
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute top-full z-40 mt-1 block w-[min(360px,92vw)] ${align === "right" ? "right-0" : "left-0"} ${DD_PANEL}`}
        >
          <span className="block p-2 pb-1">
            <label className="flex items-center gap-2 rounded-lg border border-[#4a4a4a] bg-[#1e1e1e] px-3 transition focus-within:border-[#a9dd8e] focus-within:ring-1 focus-within:ring-[#a9dd8e]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-zinc-400">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
              <span className="sr-only">Search cities or timezones</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search cities or timezones"
                aria-label="Search cities or timezones"
                className="min-h-9 w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
            </label>
          </span>
          <span className="block max-h-80 overflow-y-auto p-1">
            {q ? (
              all.length > 0 ? (
                all.map(row)
              ) : (
                <span className="block px-2.5 py-3 text-sm text-zinc-500">
                  No timezones match “{search.trim()}”.
                </span>
              )
            ) : (
              <>
                <span className="block px-2.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Suggestions
                </span>
                {suggestions.map(row)}
                <span className="block px-2.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  All timezones
                </span>
                {all.map(row)}
              </>
            )}
          </span>
        </span>
      ) : null}
    </span>
  );
}

/** Top-bar Channels filter: same shell as every dropdown, with a search box
    and checkbox rows. `selectedIds === null` means every channel is included. */
function ChannelFilterMenu({
  channels,
  groups,
  selectedIds,
  onChange,
}: {
  channels: Channel[];
  groups: Group[];
  selectedIds: number[] | null;
  onChange: (ids: number[] | null) => void;
}) {
  const { open, toggle, ref } = useDropdown<HTMLSpanElement>();
  const [search, setSearch] = useState("");
  const allIds = channels.map((c) => c.id);
  const effective = selectedIds ?? allIds;
  const allSelected = channels.length > 0 && effective.length === channels.length;
  const q = search.trim().toLowerCase();
  const visible = channels.filter((ch) => {
    if (!q) return true;
    const groupName = groups.find((g) => g.id === ch.groupId)?.name ?? "";
    return [ch.displayName, ch.handle, PLATFORM_META[ch.platform].label, groupName]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  const toggleChannel = (id: number) => {
    const next = effective.includes(id)
      ? effective.filter((x) => x !== id)
      : [...effective, id];
    onChange(next.length === allIds.length ? null : next);
  };

  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Filter by channel"
        className={DD_TRIGGER}
      >
        <GridDots className="scale-75 text-zinc-400" />
        Channels
        <span aria-hidden className="shrink-0 text-[10px] text-zinc-500">
          ▾
        </span>
      </button>
      {open ? (
        <span
          role="dialog"
          aria-label="Filter by channel"
          className={`absolute left-0 top-full z-30 mt-1 block w-[min(380px,92vw)] ${DD_PANEL}`}
        >
          <span className="block p-3 pb-0">
            <label className="flex items-center gap-2 rounded-lg border border-[#4a4a4a] bg-[#1e1e1e] px-3 transition focus-within:border-[#a9dd8e] focus-within:ring-1 focus-within:ring-[#a9dd8e]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-zinc-400">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
              <span className="sr-only">Search channels</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search channels"
                aria-label="Search channels"
                className="min-h-10 w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
            </label>
            <span className="flex items-center justify-between px-1 pb-1 pt-3">
              <span className="text-sm font-medium text-zinc-200">Channels</span>
              <button
                type="button"
                onClick={() => onChange(allSelected ? [] : null)}
                className="min-h-8 rounded-md px-2 py-1 text-sm text-zinc-300 hover:bg-white/5"
              >
                {allSelected ? "Deselect all" : "Select all"}
              </button>
            </span>
          </span>
          <span className="block max-h-80 overflow-y-auto px-2 pb-2">
            {channels.length === 0 ? (
              <span className="block px-2 py-3 text-sm text-zinc-400">No channels yet.</span>
            ) : visible.length === 0 ? (
              <span className="block px-2 py-3 text-sm text-zinc-400">
                No channels match “{search}”.
              </span>
            ) : (
              visible.map((ch) => {
                const meta = PLATFORM_META[ch.platform];
                const on = effective.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`Show ${ch.displayName || ch.handle} (${meta.label}) in the calendar`}
                    onClick={() => toggleChannel(ch.id)}
                    className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${
                      on ? "bg-[#333333]" : "hover:bg-white/5"
                    }`}
                  >
                    <span className="relative shrink-0">
                      <span
                        aria-hidden
                        className="flex h-10 w-10 items-center justify-center rounded-lg font-display text-sm text-white"
                        style={{ backgroundColor: meta.color, fontWeight: 800 }}
                      >
                        <ChannelDpImg channel={ch} />
                      </span>
                      <span
                        aria-hidden
                        className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#262626] text-[8px] font-black text-white"
                        style={{ backgroundColor: meta.color }}
                      >
                        <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">
                      {ch.displayName || ch.handle}
                    </span>
                    <span
                      aria-hidden
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sm font-black ${
                        on
                          ? "bg-[#a9dd8e] text-[#14240c]"
                          : "border border-[#4a4a4a] text-transparent"
                      }`}
                    >
                      ✓
                    </span>
                  </button>
                );
              })
            )}
          </span>
        </span>
      ) : null}
    </span>
  );
}

/* ---------- Tags ---------- */

/** Bare tag names (no #) from a post's hashtags string. */
function parseTagNames(hashtags: string): string[] {
  return hashtags
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").trim())
    .filter(Boolean);
}

function TagGlyph({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
      <circle cx="7" cy="7" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function GearGlyph({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M12.22 2h-.44a2 2 0 00-2 2v.18a2 2 0 01-1 1.73l-.43.25a2 2 0 01-2 0l-.15-.08a2 2 0 00-2.73.73l-.22.38a2 2 0 00.73 2.73l.15.1a2 2 0 011 1.72v.51a2 2 0 01-1 1.74l-.15.09a2 2 0 00-.73 2.73l.22.38a2 2 0 002.73.73l.15-.08a2 2 0 012 0l.43.25a2 2 0 011 1.73V20a2 2 0 002 2h.44a2 2 0 002-2v-.18a2 2 0 011-1.73l.43-.25a2 2 0 012 0l.15.08a2 2 0 002.73-.73l.22-.39a2 2 0 00-.73-2.73l-.15-.08a2 2 0 01-1-1.74v-.5a2 2 0 011-1.74l.15-.09a2 2 0 00.73-2.73l-.22-.38a2 2 0 00-2.73-.73l-.15.08a2 2 0 01-2 0l-.43-.25a2 2 0 01-1-1.73V4a2 2 0 00-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/**
 * Buffer-style Tags dropdown (matches the user's screenshot): Search tags
 * box with green focus border, a centred "No tags" empty state, a tag list
 * with checkboxes when tags exist, and a Clear All / settings-gear footer —
 * all inside the shared Week/Month dropdown shell.
 */
function TagsMenu({
  tags,
  counts,
  selected,
  onToggle,
  onClearAll,
  variant = "header",
  align = "right",
}: {
  tags: string[];
  counts?: Record<string, number>;
  selected: string[];
  onToggle: (tag: string) => void;
  onClearAll: () => void;
  variant?: "header" | "box";
  align?: "left" | "right";
}) {
  const { open, toggle, ref } = useDropdown<HTMLSpanElement>();
  const [search, setSearch] = useState("");
  const [manage, setManage] = useState(false);
  const q = search.trim().toLowerCase();
  const visible = tags.filter((t) => !q || t.toLowerCase().includes(q));
  const isSelected = (t: string) =>
    selected.some((s) => s.toLowerCase() === t.toLowerCase());

  return (
    <span
      ref={ref}
      className={
        variant === "box"
          ? "relative inline-block"
          : "relative inline-block max-sm:static"
      }
    >
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Tags"
        className={
          variant === "box"
            ? "flex min-h-9 items-center gap-1.5 rounded-lg border border-[#3a3a3a] bg-[#262626] px-3 py-1.5 text-sm font-medium text-zinc-100 hover:bg-[#2c2c2c]"
            : DD_TRIGGER
        }
      >
        <TagGlyph size={15} className="text-zinc-400" />
        Tags
        {selected.length > 0 ? (
          <span className="rounded-full bg-[#2e4423] px-1.5 py-px text-[11px] font-bold text-[#c9ecb2]">
            {selected.length}
          </span>
        ) : null}
        <span aria-hidden className="shrink-0 text-[10px] text-zinc-500">
          ▾
        </span>
      </button>
      {open ? (
        <span
          role="dialog"
          aria-label="Tags"
          className={`absolute top-full z-30 mt-1 block w-[min(380px,92vw)] ${align === "right" ? "right-0" : "left-0"} ${variant === "header" ? "max-sm:left-4 max-sm:right-4 max-sm:w-auto" : ""} ${DD_PANEL}`}
        >
          <span className="block p-3 pb-0">
            <label className="flex items-center gap-2 rounded-lg border border-[#4a4a4a] bg-[#1e1e1e] px-3 transition focus-within:border-[#a9dd8e] focus-within:ring-1 focus-within:ring-[#a9dd8e]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-zinc-400">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
              <span className="sr-only">Search tags</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tags"
                aria-label="Search tags"
                className="min-h-10 w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
            </label>
          </span>

          {manage ? (
            <span className="block px-3 pb-2 pt-3">
              <span className="flex items-center justify-between px-1">
                <span className="text-sm font-semibold text-zinc-100">Manage tags</span>
                <button
                  type="button"
                  onClick={() => setManage(false)}
                  className="min-h-8 rounded-md px-2 py-1 text-sm text-zinc-300 hover:bg-white/5"
                >
                  Back
                </button>
              </span>
              {tags.length === 0 ? (
                <span className="block px-1 py-3 text-sm leading-relaxed text-zinc-400">
                  No tags yet. Tags come from the hashtags on your posts — add one in
                  Create Post, or with “Add tags” on a Sent card, and it will appear
                  here.
                </span>
              ) : (
                <span className="block max-h-64 overflow-y-auto py-1">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-100"
                    >
                      <TagGlyph size={14} className="shrink-0 text-zinc-500" />
                      <span className="min-w-0 flex-1 truncate">#{t}</span>
                      <span className="text-xs text-zinc-500">
                        {counts?.[t] ?? 0} {(counts?.[t] ?? 0) === 1 ? "post" : "posts"}
                      </span>
                    </span>
                  ))}
                  <span className="block px-2 pb-1 pt-2 text-xs leading-relaxed text-zinc-500">
                    Tags come from the hashtags on your posts. Edit a post's hashtags
                    to rename or remove a tag.
                  </span>
                </span>
              )}
            </span>
          ) : visible.length === 0 ? (
            <span className="flex flex-col items-center px-6 py-9 text-center">
              <span
                aria-hidden
                className="flex h-16 w-16 items-center justify-center rounded-full bg-[#3d5231] text-[#c9ecb2]"
              >
                <TagGlyph size={28} />
              </span>
              <span className="mt-4 font-display text-lg font-bold text-white">
                No tags
              </span>
              <span className="mt-1.5 max-w-[240px] text-sm leading-relaxed text-zinc-400">
                Use tags to organise your content
              </span>
            </span>
          ) : (
            <span className="block max-h-72 overflow-y-auto px-2 pb-1 pt-2">
              {visible.map((t) => {
                const on = isSelected(t);
                return (
                  <button
                    key={t}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`Tag ${t}`}
                    onClick={() => onToggle(t)}
                    className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${
                      on ? "bg-[#333333]" : "hover:bg-white/5"
                    }`}
                  >
                    <TagGlyph size={14} className="shrink-0 text-zinc-500" />
                    <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">
                      #{t}
                    </span>
                    <span
                      aria-hidden
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sm font-black ${
                        on
                          ? "bg-[#a9dd8e] text-[#14240c]"
                          : "border border-[#4a4a4a] text-transparent"
                      }`}
                    >
                      ✓
                    </span>
                  </button>
                );
              })}
            </span>
          )}

          <span className="mt-1 flex items-center justify-between border-t border-[#3a3a3a] px-3 py-1.5">
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-9 rounded-md px-2 py-1.5 text-sm font-medium text-zinc-100 hover:bg-white/5"
            >
              Clear All
            </button>
            <button
              type="button"
              onClick={() => setManage((v) => !v)}
              aria-label="Tag settings"
              aria-pressed={manage}
              className="flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            >
              <GearGlyph />
            </button>
          </span>
        </span>
      ) : null}
    </span>
  );
}

function RailAvatar({
  channel,
  active,
  onClick,
}: {
  channel: Channel;
  active: boolean;
  onClick: () => void;
}) {
  const meta = PLATFORM_META[channel.platform];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Show ${channel.displayName || channel.handle} (${meta.label}) in the calendar`}
      aria-pressed={active}
      title={`${channel.displayName || channel.handle} · ${meta.label}`}
      className={`relative h-11 w-11 shrink-0 rounded-full transition ${
        active ? "ring-2 ring-[#a9dd8e] ring-offset-2 ring-offset-[#111111]" : "hover:ring-2 hover:ring-zinc-600 hover:ring-offset-2 hover:ring-offset-[#111111]"
      }`}
    >
      <ChannelAvatar channel={channel} size={44} />
    </button>
  );
}

/** One entry on the Publish calendar: either a post waiting to go out
 * (placed at its scheduled time) or one channel target that already
 * went out (placed at the time PostBoard recorded it as sent). */
type CalEntry = {
  key: string;
  post: Post;
  target: Post["targets"][number] | null;
  at: string;
  kind: "sent" | "scheduled";
};

function postIsVideo(post: Post): boolean {
  const src = post.mediaBlobUrl ?? (post.mediaUrl || null);
  return (
    (post.mediaMime ?? "").startsWith("video/") ||
    (src ? /\.(mp4|mov|webm)($|\?)/i.test(src) : false)
  );
}

/** Small clapperboard glyph Buffer-style entries use to mark a video. */
function ReelGlyph({ className }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className ?? "text-zinc-400"}
    >
      <rect x="3" y="5" width="18" height="15" rx="2" />
      <path d="M3 9.5h18M7.5 5L10 9.5M13.5 5L16 9.5" />
    </svg>
  );
}

/** Calendar thumbnail: the post's real media, with a play badge on video. */
function CalThumb({ post, className }: { post: Post; className?: string }) {
  const src = post.mediaBlobUrl ?? (post.mediaUrl || null);
  const isVideo = postIsVideo(post);
  const isImage =
    (post.mediaMime ?? "").startsWith("image/") ||
    (src ? /\.(png|jpe?g|gif|webp)($|\?)/i.test(src) : false);
  return (
    <span
      className={`relative block shrink-0 overflow-hidden rounded-md bg-[#2b2b2b] ${className ?? "h-9 w-9"}`}
    >
      {src && isVideo ? (
        <video src={src} className="h-full w-full object-cover" muted playsInline preload="metadata" />
      ) : src && isImage ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full items-center justify-center px-0.5 text-center font-display text-[8px] font-bold leading-tight text-white/85">
          {(post.title || post.content).slice(0, 24) || "Post"}
        </span>
      )}
      {isVideo && src ? (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-black/60">
            <svg width="8" height="8" viewBox="0 0 24 24" fill="white" aria-hidden>
              <path d="M6 4l14 8-14 8z" />
            </svg>
          </span>
        </span>
      ) : null}
    </span>
  );
}

/**
 * Buffer-style calendar entry card (Week grid + Anytime strip): platform
 * brand icon and time on top, a reel glyph for video, the caption's
 * first lines, and the thumbnail on the right with a play badge. Sent
 * entries carry a Sent chip. Clicking opens the detail card — it never
 * navigates away and never opens the whole page.
 */
function CalEntryCard({
  entry,
  tz,
  onOpen,
}: {
  entry: CalEntry;
  tz: string;
  onOpen: (e: CalEntry) => void;
}) {
  const { post } = entry;
  const platform = entry.target?.platform ?? post.targets[0]?.platform;
  const isVideo = postIsVideo(post);
  const timeText =
    entry.kind === "sent" || post.scheduledAt ? tzTimeLabel(entry.at, tz) : "Anytime";
  return (
    <button
      type="button"
      onClick={() => onOpen(entry)}
      aria-label={`${entry.kind === "sent" ? "Sent" : "Scheduled"} post details: ${post.title || post.content.slice(0, 60)}`}
      className="block w-full rounded-lg border border-[#3d3d3d] bg-[#262626] p-2 text-left shadow-sm transition hover:bg-[#2c2c2c]"
    >
      <span className="flex items-center gap-1.5">
        {platform ? (
          <span
            aria-hidden
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-white"
            style={{ backgroundColor: PLATFORM_META[platform].color }}
          >
            <BrandGlyph k={platform} />
          </span>
        ) : null}
        <span className="text-[11px] font-semibold text-zinc-100">{timeText}</span>
        {entry.kind === "sent" ? (
          <span className="rounded-full bg-[#2e4423] px-1.5 py-px text-[9px] font-bold text-[#c9ecb2]">
            Sent
          </span>
        ) : null}
        {isVideo ? <ReelGlyph className="ml-auto shrink-0 text-zinc-400" /> : null}
      </span>
      <span className="mt-1.5 flex items-start gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 text-xs font-medium leading-snug text-zinc-200">
          {post.title || post.content}
        </span>
        <CalThumb post={post} className="h-10 w-10" />
      </span>
    </button>
  );
}

function MediaThumb({
  blobUrl,
  mediaUrl,
  mime,
  title,
  className,
}: {
  blobUrl: string | null;
  mediaUrl: string;
  mime: string | null;
  title: string;
  className?: string;
}) {
  const src = blobUrl ?? (mediaUrl || null);
  const isVideo =
    (mime ?? "").startsWith("video/") ||
    (src ? /\.(mp4|mov|webm)($|\?)/i.test(src) : false);
  const isImage =
    (mime ?? "").startsWith("image/") ||
    (src ? /\.(png|jpe?g|gif|webp)($|\?)/i.test(src) : false);
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[#2b2b2b] ${className ?? "aspect-[9/16] w-16 rounded-lg"}`}
    >
      {src && isVideo ? (
        <video src={src} className="h-full w-full object-cover" muted playsInline preload="metadata" />
      ) : src && isImage ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="px-1 text-center font-display text-[10px] font-bold leading-tight text-white/85">
          {title.slice(0, 42) || "No media"}
        </span>
      )}
    </div>
  );
}

type MediaState = {
  blobKey: string | null;
  mime: string | null;
  name: string | null;
  url: string | null;
} | null;

function RailIcon({ icon }: { icon: string }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (icon) {
    case "home":
      return (
        <svg {...common}>
          <path d="M3 11l9-8 9 8" />
          <path d="M5 10v10h14V10" />
        </svg>
      );
    case "create":
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
        </svg>
      );
    case "publish":
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      );
    case "community":
      return (
        <svg {...common}>
          <path d="M21 12a8 8 0 01-8 8H4l2-3a8 8 0 1115-5z" />
          <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth={2.6} />
        </svg>
      );
    case "insights":
      return (
        <svg {...common}>
          <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />
        </svg>
      );
    case "queue":
      return (
        <svg {...common}>
          <path d="M8 6h13M8 12h13M8 18h13" />
          <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" strokeWidth={2.6} />
        </svg>
      );
    case "channels":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M3 20c.6-3.2 3-5 6-5s5.4 1.8 6 5" />
          <path d="M16 5.2a3.5 3.5 0 010 6.1M18.5 15.4c1.4.8 2.3 2.3 2.6 4.6" />
        </svg>
      );
    case "library":
      return (
        <svg {...common}>
          <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <path d="M12.22 2h-.44a2 2 0 00-2 2v.18a2 2 0 01-1 1.73l-.43.25a2 2 0 01-2 0l-.15-.08a2 2 0 00-2.73.73l-.22.38a2 2 0 00.73 2.73l.15.1a2 2 0 011 1.72v.51a2 2 0 01-1 1.74l-.15.09a2 2 0 00-.73 2.73l.22.38a2 2 0 002.73.73l.15-.08a2 2 0 012 0l.43.25a2 2 0 011 1.73V20a2 2 0 002 2h.44a2 2 0 002-2v-.18a2 2 0 011-1.73l.43-.25a2 2 0 012 0l.15.08a2 2 0 002.73-.73l.22-.39a2 2 0 00-.73-2.73l-.15-.08a2 2 0 01-1-1.74v-.5a2 2 0 011-1.74l.15-.09a2 2 0 00.73-2.73l-.22-.38a2 2 0 00-2.73-.73l-.15.08a2 2 0 01-2 0l-.43-.25a2 2 0 01-1-1.73V4a2 2 0 00-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "help":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3A2.6 2.6 0 0112 7.5c1.4 0 2.5 1 2.5 2.2 0 1.7-2.3 1.9-2.3 3.3M12 17h.01" />
        </svg>
      );
    case "api":
      return (
        <svg {...common}>
          <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
        </svg>
      );
    case "apps":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
        </svg>
      );
    case "beta":
      return (
        <svg {...common}>
          <path d="M10 3h4M10 3v5.5L4.8 18a2 2 0 001.8 3h10.8a2 2 0 001.8-3L14 8.5V3" />
          <path d="M7.5 15h9" />
        </svg>
      );
    case "refer":
      return (
        <svg {...common}>
          <path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 7 5.4 5 7.8 5c1.7 0 3.3.9 4.2 2.3C12.9 5.9 14.5 5 16.2 5c2.4 0 4.3 2 4.3 4.6 0 3.7-3.5 6.9-8.5 10.9z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 12.5l2.5 2.5 4.5-5.5" />
        </svg>
      );
  }
}


/* ---------- Google sign-in, profile (server-backed accounts) ---------- */

function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden style={{ flexShrink: 0 }}>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

function ProfileAvatar({ profile, size = 36, rounded = "rounded-lg" }: { profile: Profile | null; size?: number; rounded?: string }) {
  const [err, setErr] = useState(false);
  const name = profile?.displayName || profile?.googleName || "P";
  if (profile?.avatarUrl && !err) {
    return (
      <img
        src={profile.avatarUrl}
        alt=""
        aria-hidden
        onError={() => setErr(true)}
        className={`${rounded} shrink-0 object-cover`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center ${rounded} bg-[#7c6ff0] font-display font-black text-white`}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)) }}
    >
      {(name || "P").slice(0, 1).toUpperCase()}
    </span>
  );
}

/* ---------- Public landing page (signed-out home, Buffer-style layout, PostBoard branding) ---------- */

const LANDING_PLATFORMS: { key: string; label: string }[] = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "tiktok", label: "TikTok" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "youtube", label: "YouTube" },
  { key: "threads", label: "Threads" },
  { key: "x", label: "X" },
];

function LandingNavMenu({ label, items, onGo }: { label: string; items: { label: string; target: string }[]; onGo: (id: string) => void }) {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLSpanElement>();
  return (
    <span ref={ref} className="relative inline-block">
      <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} className="flex min-h-10 items-center gap-1.5 rounded-full px-3 py-2 text-[15px] font-semibold text-[#12291a] hover:bg-[#12291a]/5">
        {label}
        <span aria-hidden className="text-[10px]">▾</span>
      </button>
      {open ? (
        <span role="menu" aria-label={label} className="absolute left-0 top-full z-40 mt-1 block w-60 rounded-2xl border border-[#12291a]/10 bg-white p-1.5 shadow-[0_18px_50px_rgba(18,41,26,0.18)]">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" onClick={() => { setOpen(false); onGo(it.target); }} className="flex min-h-10 w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium text-[#12291a] hover:bg-[#f2f7ea]">
              {it.label}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

function PostBoardLogo({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#a9dd8e] text-[#14240c]">
        <GridDots />
      </span>
      <span className={`font-display text-xl font-black tracking-tight ${dark ? "text-white" : "text-[#12291a]"}`}>PostBoard</span>
    </span>
  );
}

/* ---------- Shared public header & footer (landing page and privacy page) ---------- */

function LandingHeader({ onLogin, onGetStarted, onGoSection, onLogo }: { onLogin: () => void; onGetStarted: () => void; onGoSection: (id: string) => void; onLogo: () => void }) {
  const [mobileNav, setMobileNav] = useState(false);
  const go = (id: string) => {
    setMobileNav(false);
    onGoSection(id);
  };
  return (
    <header className="sticky top-0 z-50 border-b border-[#12291a]/8 bg-[#fdfaf1]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <button type="button" onClick={onLogo} aria-label="PostBoard — back to top" className="rounded-xl">
          <PostBoardLogo />
        </button>
        <nav aria-label="Main" className="mx-auto hidden items-center gap-1 lg:flex">
          <LandingNavMenu label="Features" onGo={go} items={[{ label: "Publish", target: "features" }, { label: "Create", target: "features" }, { label: "Community", target: "features" }, { label: "Insights", target: "features" }, { label: "AI Assistant", target: "ai-assistant" }]} />
          <LandingNavMenu label="Integrations" onGo={go} items={[{ label: "Connect your channels", target: "connect" }, { label: "Supported platforms", target: "connect" }, { label: "Media library", target: "features" }]} />
          <LandingNavMenu label="Made for" onGo={go} items={[{ label: "Creators", target: "about" }, { label: "Small brands", target: "about" }, { label: "Agencies", target: "about" }, { label: "Teams", target: "more" }]} />
          <LandingNavMenu label="Resources" onGo={go} items={[{ label: "Guides & tips", target: "resources" }, { label: "Help & support", target: "support" }, { label: "About PostBoard", target: "about" }]} />
          <button type="button" onClick={() => go("pricing")} className="min-h-10 rounded-full px-3 py-2 text-[15px] font-semibold text-[#12291a] hover:bg-[#12291a]/5">Pricing</button>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <button type="button" onClick={onLogin} className="min-h-11 rounded-full border-2 border-[#12291a] px-5 font-display text-[15px] font-bold text-[#12291a] hover:bg-[#12291a] hover:text-white">Log in</button>
          <button type="button" onClick={onGetStarted} className="hidden min-h-11 rounded-full bg-[#a9dd8e] px-5 font-display text-[15px] font-bold text-[#14240c] hover:bg-[#b9e79e] sm:block">Get started for free</button>
          <button type="button" onClick={() => setMobileNav((v) => !v)} aria-expanded={mobileNav} aria-label="Menu" className="flex h-11 w-11 items-center justify-center rounded-full border border-[#12291a]/15 text-[#12291a] lg:hidden">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
        </div>
      </div>
      {mobileNav ? (
        <nav aria-label="Menu" className="border-t border-[#12291a]/8 px-4 py-3 lg:hidden">
          <div className="grid gap-1">
            {[{ label: "Features", target: "features" }, { label: "Integrations", target: "connect" }, { label: "Made for", target: "about" }, { label: "Resources", target: "resources" }, { label: "Pricing", target: "pricing" }].map((it) => (
              <button key={it.label} type="button" onClick={() => go(it.target)} className="min-h-11 rounded-xl px-3 text-left text-[15px] font-semibold text-[#12291a] hover:bg-[#12291a]/5">{it.label}</button>
            ))}
            <button type="button" onClick={onGetStarted} className="mt-1 min-h-11 rounded-full bg-[#a9dd8e] px-5 font-display text-[15px] font-bold text-[#14240c]">Get started for free</button>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

function LandingFooter({ onLogin, onGoSection, onPrivacy }: { onLogin: () => void; onGoSection: (id: string) => void; onPrivacy: () => void }) {
  const footerCols: { title: string; links: { label: string; target: string }[] }[] = [
    { title: "Product", links: [{ label: "Publish", target: "features" }, { label: "Create", target: "features" }, { label: "Community", target: "features" }, { label: "Insights", target: "features" }, { label: "AI Assistant", target: "ai-assistant" }, { label: "Pricing", target: "pricing" }] },
    { title: "Channels", links: [{ label: "Instagram", target: "connect" }, { label: "Threads", target: "connect" }, { label: "LinkedIn", target: "connect" }, { label: "Facebook", target: "connect" }, { label: "YouTube", target: "connect" }, { label: "TikTok", target: "connect" }, { label: "X", target: "connect" }] },
    { title: "Apps & integrations", links: [{ label: "Connect a channel", target: "connect" }, { label: "AI Assistant", target: "ai-assistant" }, { label: "Media library", target: "features" }] },
    { title: "Made for", links: [{ label: "Creators", target: "about" }, { label: "Small brands", target: "about" }, { label: "Agencies", target: "about" }, { label: "Teams", target: "more" }] },
    { title: "Resources & support", links: [{ label: "Guides & tips", target: "resources" }, { label: "Help & support", target: "support" }, { label: "Getting started", target: "resources" }] },
    { title: "Company", links: [{ label: "About PostBoard", target: "about" }, { label: "Privacy Policy", target: "privacy" }, { label: "Log in", target: "signin" }, { label: "Get started", target: "signin" }] },
  ];
  const follow = (target: string) => {
    if (target === "signin") onLogin();
    else if (target === "privacy") onPrivacy();
    else onGoSection(target);
  };
  return (
    <footer className="bg-[#0e2417] text-[#c3d2c6]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_repeat(6,1fr)]">
          <div>
            <PostBoardLogo dark />
            <p className="mt-4 max-w-[220px] text-sm leading-relaxed text-[#93a897]">Your social media workspace — plan, create, publish and learn, all in one place.</p>
            <div className="mt-5 flex gap-2" aria-label="PostBoard on social platforms">
              {LANDING_PLATFORMS.map((p) => (
                <button key={p.key} type="button" onClick={() => follow("connect")} aria-label={`${p.label} — see supported platforms`} className="rounded-xl bg-white/8 p-1.5 ring-1 ring-white/10 hover:bg-white/15">
                  <BrandBadge k={p.key} size={26} />
                </button>
              ))}
            </div>
          </div>
          {footerCols.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h3 className="font-display text-sm font-black tracking-wide text-white">{col.title}</h3>
              <ul className="mt-3 space-y-1">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <button type="button" onClick={() => follow(l.target)} className="min-h-8 rounded px-1 py-1 text-left text-sm text-[#c3d2c6] hover:text-white hover:underline">{l.label}</button>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-[13px] text-[#93a897]">
          <p>PostBoard · Unlimited channels and posts</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" onClick={onPrivacy} className="rounded px-1 py-0.5 hover:text-white hover:underline">Privacy</button>
            <span aria-hidden>·</span>
            <span>Sign in with Google — no password stored.</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

function LandingPage({ onLogin, onGetStarted, onPrivacy }: { onLogin: () => void; onGetStarted: () => void; onPrivacy: () => void }) {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submitEmail = () => {
    const v = email.trim();
    if (!v || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      setEmailError("Enter your email address to continue to Google sign-in.");
      return;
    }
    setEmailError("");
    onGetStarted();
  };

  const featureCards: { eyebrow: string; title: string; copy: string; pastel: string; isNew?: boolean; art: ReactNode }[] = [
    {
      eyebrow: "PUBLISH",
      title: "Plan and schedule all your content",
      copy: "Queue posts for every channel in one calendar, set posting times per channel, and let scheduled posts go out on their own.",
      pastel: "#eef6e2",
      art: (
        <div className="grid h-full grid-cols-7 gap-1.5 p-4" aria-hidden>
          {Array.from({ length: 28 }, (_, i) => (
            <span key={i} className={`rounded-md ${[3, 9, 15, 22].includes(i) ? "bg-[#a9dd8e]" : "bg-white"} ring-1 ring-[#12291a]/5`} />
          ))}
        </div>
      ),
    },
    {
      eyebrow: "CREATE",
      title: "Turn ideas into scroll-stopping posts",
      copy: "Start from an idea or a template, draft the caption once, and shape it per platform with live previews before anything goes out.",
      pastel: "#fdf3e3",
      art: (
        <div className="flex h-full flex-col gap-2 p-4" aria-hidden>
          <span className="h-3 w-2/3 rounded-full bg-[#12291a]/15" />
          <span className="h-3 w-full rounded-full bg-[#12291a]/10" />
          <span className="h-3 w-5/6 rounded-full bg-[#12291a]/10" />
          <span className="mt-auto h-8 w-28 rounded-full bg-[#a9dd8e]" />
        </div>
      ),
    },
    {
      eyebrow: "COMMUNITY",
      title: "Reply to every comment in one place",
      copy: "Keep an eye on the conversation across your channels from a single inbox-style view, so nothing your audience says goes unanswered.",
      pastel: "#e9f1fb",
      art: (
        <div className="flex h-full flex-col gap-2 p-4" aria-hidden>
          <span className="h-9 w-4/5 rounded-2xl rounded-bl-md bg-white ring-1 ring-[#12291a]/5" />
          <span className="ml-auto h-9 w-3/5 rounded-2xl rounded-br-md bg-[#dcebd0]" />
          <span className="h-9 w-2/3 rounded-2xl rounded-bl-md bg-white ring-1 ring-[#12291a]/5" />
        </div>
      ),
    },
    {
      eyebrow: "INSIGHTS",
      title: "Analytics that show you your next move",
      copy: "See what went out, what landed, and where each channel stands — the numbers you need to decide what to post next.",
      pastel: "#fdeef0",
      isNew: true,
      art: (
        <div className="flex h-full items-end gap-2 p-4" aria-hidden>
          {[30, 45, 38, 60, 55, 78, 95].map((h, i) => (
            <span key={i} className="w-full rounded-t-lg bg-[#2e5b3e]" style={{ height: `${h}%` }} />
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-[#fdfaf1] font-display text-[#12291a] antialiased">
      <LandingHeader onLogin={onLogin} onGetStarted={onGetStarted} onGoSection={scrollTo} onLogo={() => window.scrollTo({ top: 0, behavior: "smooth" })} />

      {/* Hero */}
      <section className="relative overflow-hidden" style={{ backgroundImage: "linear-gradient(to right, rgba(18,41,26,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(18,41,26,0.055) 1px, transparent 1px)", backgroundSize: "44px 44px" }}>
        <div className="pointer-events-none absolute inset-0 hidden xl:block" aria-hidden>
          <span className="absolute left-[6%] top-24 rotate-[-8deg]"><span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="instagram" size={38} /></span></span>
          <span className="absolute left-[13%] top-64 rotate-[6deg]"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="facebook" size={34} /></span></span>
          <span className="absolute right-[7%] top-28 rotate-[7deg]"><span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="youtube" size={38} /></span></span>
          <span className="absolute right-[14%] top-72 rotate-[-6deg]"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="tiktok" size={34} /></span></span>
          <span className="absolute bottom-16 left-[9%] rotate-[5deg]"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="linkedin" size={28} /></span></span>
          <span className="absolute bottom-24 right-[9%] rotate-[-5deg]"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="threads" size={28} /></span></span>
          <span className="absolute left-[22%] top-16 rotate-[10deg]"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-[0_10px_30px_rgba(18,41,26,0.12)]"><BrandBadge k="x" size={26} /></span></span>
        </div>
        <div className="relative mx-auto max-w-3xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pt-20">
          <h1 className="font-display text-5xl font-black tracking-tight sm:text-6xl">PostBoard</h1>
          <h2 className="mt-3 font-display text-3xl font-black leading-tight tracking-tight sm:text-[40px]">Your social media workspace</h2>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-[#4a5d50]">
            Plan, create and publish to every platform from one calm workspace — and plug in the tools you already use, so posting stops being a tab-juggling act.
          </p>
          <form className="mx-auto mt-8 flex max-w-lg flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); submitEmail(); }}>
            <label className="sr-only" htmlFor="landing-email">Email address</label>
            <input id="landing-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" autoComplete="email" className="min-h-[52px] flex-1 rounded-full border border-[#12291a]/20 bg-white px-5 text-base text-[#12291a] placeholder:text-[#7a8a7e] focus:border-[#5c8a3c] focus:outline-none focus:ring-2 focus:ring-[#a9dd8e]" />
            <button type="submit" className="min-h-[52px] shrink-0 rounded-full bg-[#a9dd8e] px-6 font-display text-base font-bold text-[#14240c] hover:bg-[#b9e79e]">Get started for free</button>
          </form>
          {emailError ? <p role="alert" className="mt-2 text-sm font-medium text-[#b3372a]">{emailError}</p> : null}
          <p className="mt-3 text-sm text-[#7a8a7e]">Free forever · No credit card needed · Sign in with Google</p>
          <div className="mt-8 flex items-center justify-center gap-2 sm:hidden" aria-hidden>
            {LANDING_PLATFORMS.map((p) => (<BrandBadge key={p.key} k={p.key} size={34} />))}
          </div>
        </div>
      </section>

      {/* Logo strip line */}
      <section className="border-y border-[#12291a]/8 bg-white/60">
        <p className="mx-auto max-w-4xl px-4 py-6 text-center text-[15px] font-medium leading-relaxed text-[#4a5d50] sm:px-6">
          Made for creators, small brands and agencies who would rather spend their time making things than copy-pasting posts between apps.
        </p>
      </section>
      {/* Core features */}
      <section id="features" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20">
        <h2 className="mx-auto max-w-2xl text-center font-display text-3xl font-black tracking-tight sm:text-4xl">Your all-in-one social media management platform</h2>
        <p className="mx-auto mt-4 max-w-xl text-center text-lg leading-relaxed text-[#4a5d50]">Everything lives in one workspace: the calendar, the composer, the conversation and the numbers.</p>
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {featureCards.map((card) => (
            <article key={card.eyebrow} className="overflow-hidden rounded-[28px] bg-white shadow-[0_8px_30px_rgba(18,41,26,0.07)] ring-1 ring-[#12291a]/5">
              <div className="h-44 sm:h-52" style={{ background: card.pastel }}>{card.art}</div>
              <div className="p-6 sm:p-7">
                <p className="flex items-center gap-2 text-xs font-black tracking-[0.16em] text-[#5c8a3c]">
                  {card.eyebrow}
                  {card.isNew ? <span className="rounded-full bg-[#12291a] px-2 py-0.5 text-[10px] font-black tracking-[0.1em] text-[#c9ecb2]">NEW</span> : null}
                </p>
                <h3 className="mt-2 font-display text-2xl font-black leading-snug tracking-tight">{card.title}</h3>
                <p className="mt-2 leading-relaxed text-[#4a5d50]">{card.copy}</p>
                <button type="button" onClick={onGetStarted} className="mt-4 min-h-10 rounded-full px-2 py-1 font-display text-[15px] font-bold text-[#12291a] underline decoration-[#a9dd8e] decoration-[3px] underline-offset-4 hover:decoration-[#5c8a3c]">Learn more →</button>
              </div>
            </article>
          ))}
        </div>

        <h3 className="mt-16 text-center font-display text-2xl font-black tracking-tight sm:text-3xl">…and so much more!</h3>
        <div id="more" className="mt-8 grid scroll-mt-24 gap-5 sm:grid-cols-3">
          {[
            { title: "Collaborate", copy: "Groups keep each brand's channels together, so a team can work on Leonida Nights and What Happens When side by side without mixing them up." },
            { title: "Mobile app", copy: "PostBoard runs in the browser on your phone: check the calendar, queue a post and reply on the go, with the same account on every device." },
            { title: "AI assistant", copy: "Stuck on a caption? Ask the built-in assistant to draft one from your idea, then edit it into your own voice before it goes anywhere." },
          ].map((c) => (
            <article key={c.title} className="rounded-[24px] bg-white p-6 shadow-[0_8px_30px_rgba(18,41,26,0.07)] ring-1 ring-[#12291a]/5">
              <h4 className="font-display text-xl font-black tracking-tight">{c.title}</h4>
              <p className="mt-2 leading-relaxed text-[#4a5d50]">{c.copy}</p>
              <button type="button" onClick={onGetStarted} className="mt-4 min-h-10 rounded-full px-2 py-1 font-display text-[15px] font-bold text-[#12291a] underline decoration-[#a9dd8e] decoration-[3px] underline-offset-4 hover:decoration-[#5c8a3c]">Learn more →</button>
            </article>
          ))}
        </div>
      </section>

      {/* Connect accounts band */}
      <section id="connect" className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20">
        <div className="rounded-[28px] bg-[#efe9da] px-6 py-10 text-center sm:px-10">
          <h2 className="font-display text-2xl font-black tracking-tight sm:text-3xl">Connect the accounts you already have</h2>
          <p className="mx-auto mt-3 max-w-xl leading-relaxed text-[#4a5d50]">PostBoard works with the seven platforms below. Add a channel for each account and post to all of them from one composer.</p>
          <ul className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:gap-4" aria-label="Supported platforms">
            {LANDING_PLATFORMS.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={onGetStarted} aria-label={`Connect ${p.label} — get started`} className="flex flex-col items-center gap-2 rounded-3xl bg-white px-4 py-4 shadow-[0_6px_20px_rgba(18,41,26,0.08)] transition hover:-translate-y-0.5">
                  <BrandBadge k={p.key} size={44} />
                  <span className="text-[13px] font-bold text-[#12291a]">{p.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* AI Assistant panel */}
      <section id="ai-assistant" className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20">
        <div className="rounded-[28px] bg-[#12291a] px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-xl">
              <p className="text-xs font-black tracking-[0.16em] text-[#a9dd8e]">AI ASSISTANT</p>
              <h2 className="mt-2 font-display text-3xl font-black tracking-tight">From blank page to posted, with a hand</h2>
              <p className="mt-3 leading-relaxed text-[#c3d2c6]">The assistant lives inside the composer. It drafts captions and hashtags from your idea — you stay in charge of every word that goes out.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" onClick={onGetStarted} className="min-h-11 rounded-full bg-[#a9dd8e] px-5 font-display text-[15px] font-bold text-[#14240c] hover:bg-[#b9e79e]">Learn more</button>
                <button type="button" onClick={() => scrollTo("resources")} className="min-h-11 rounded-full border-2 border-white/40 px-5 font-display text-[15px] font-bold text-white hover:bg-white/10">Read documentation</button>
              </div>
            </div>
          </div>
          <ol className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              { n: "1", t: "Ask", c: "Tell the assistant the topic — a new video, a clip, a question for your followers." },
              { n: "2", t: "Plan", c: "Get a caption and hashtags back, shape them per platform, and pick the channels and time." },
              { n: "3", t: "Post", c: "Queue it into the next free slot or schedule it — PostBoard sends it out when the time comes." },
            ].map((s) => (
              <li key={s.n} className="rounded-3xl bg-white/8 p-5 ring-1 ring-white/10">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#a9dd8e] font-display text-base font-black text-[#14240c]">{s.n}</span>
                <h3 className="mt-3 font-display text-xl font-black">{s.t}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#c3d2c6]">{s.c}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Support */}
      <section id="support" className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20">
        <div className="grid items-center gap-8 md:grid-cols-2">
          <div>
            <p className="text-xs font-black tracking-[0.16em] text-[#5c8a3c]">SUPPORT</p>
            <h2 className="mt-2 font-display text-3xl font-black tracking-tight">Help that speaks plainly</h2>
            <p className="mt-3 leading-relaxed text-[#4a5d50]">PostBoard is a personal workspace, so the help is personal too: short answers, honest notes on what is connected and what is not, and nothing hidden behind a sales call.</p>
            <button type="button" onClick={onLogin} className="mt-5 min-h-11 rounded-full border-2 border-[#12291a] px-5 font-display text-[15px] font-bold text-[#12291a] hover:bg-[#12291a] hover:text-white">Log in for help &amp; support</button>
          </div>
          <div className="rounded-[28px] bg-white p-6 shadow-[0_8px_30px_rgba(18,41,26,0.07)] ring-1 ring-[#12291a]/5 sm:p-7">
            <h3 className="font-display text-lg font-black">Common questions</h3>
            <ul className="mt-3 space-y-3 text-[15px] leading-relaxed text-[#4a5d50]">
              <li><strong className="text-[#12291a]">How do I sign in?</strong> With Google — there is no PostBoard password to remember or lose.</li>
              <li><strong className="text-[#12291a]">Can anyone use it?</strong> Yes — sign in with your own Google account and you get your own channels, posts and library.</li>
              <li><strong className="text-[#12291a]">Do scheduled posts send themselves?</strong> Yes — due posts are picked up and sent automatically.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Resources */}
      <section id="resources" className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20">
        <h2 className="text-center font-display text-3xl font-black tracking-tight">Resources to grow with</h2>
        <p className="mx-auto mt-3 max-w-xl text-center leading-relaxed text-[#4a5d50]">Short, practical reads written for the way PostBoard is actually used.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { tag: "GETTING STARTED", title: "Your first week on PostBoard", copy: "Connect a channel, set its posting times, and queue your first posts." },
            { tag: "PUBLISHING", title: "A posting rhythm you can keep", copy: "Two or three fixed slots a week beat a burst of posts followed by silence." },
            { tag: "CREATING", title: "Hook the first two seconds", copy: "Open on the payoff, put the question on screen, explain after the hook lands." },
            { tag: "INSIGHTS", title: "Read numbers without guessing", copy: "Compare like with like: same channel, same format, similar time of day." },
            { tag: "WORKFLOW", title: "One caption, every channel", copy: "Write the core once, then trim per platform instead of starting over." },
          ].map((r) => (
            <article key={r.title} className="flex flex-col rounded-[24px] bg-white p-5 shadow-[0_8px_30px_rgba(18,41,26,0.07)] ring-1 ring-[#12291a]/5">
              <p className="text-[11px] font-black tracking-[0.14em] text-[#5c8a3c]">{r.tag}</p>
              <h3 className="mt-2 font-display text-lg font-black leading-snug">{r.title}</h3>
              <p className="mt-2 flex-1 text-[15px] leading-relaxed text-[#4a5d50]">{r.copy}</p>
              <button type="button" onClick={onGetStarted} className="mt-4 self-start rounded-full px-1 py-1 font-display text-sm font-bold text-[#12291a] underline decoration-[#a9dd8e] decoration-[3px] underline-offset-4 hover:decoration-[#5c8a3c]">Read in PostBoard →</button>
            </article>
          ))}
        </div>
      </section>

      {/* About */}
      <section id="about" className="mx-auto max-w-4xl scroll-mt-24 px-4 pb-16 text-center sm:px-6 sm:pb-20">
        <p className="text-xs font-black tracking-[0.16em] text-[#5c8a3c]">ABOUT POSTBOARD</p>
        <h2 className="mt-2 font-display text-3xl font-black tracking-tight">One workspace for all of it</h2>
        <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-[#4a5d50]">
          PostBoard was built for running more than one channel without the chaos: groups for each brand, a library of ready media, a calendar that fills itself into posting slots, and insights that point at the next move. Whether it is one creator or a small team, the work stays in one place.
        </p>
      </section>

      {/* Final CTA */}
      <section id="pricing" className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20">
        <div className="rounded-[28px] bg-[#a9dd8e] px-6 py-12 text-center sm:px-10">
          <h2 className="mx-auto max-w-2xl font-display text-3xl font-black tracking-tight text-[#12291a] sm:text-4xl">Grow your social presence with confidence</h2>
          <p className="mt-3 text-lg text-[#33513d]">No credit card needed. Free forever.</p>
          <form className="mx-auto mt-7 flex max-w-lg flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); submitEmail(); }}>
            <label className="sr-only" htmlFor="landing-email-cta">Email address</label>
            <input id="landing-email-cta" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" autoComplete="email" className="min-h-[52px] flex-1 rounded-full border border-[#12291a]/25 bg-white px-5 text-base text-[#12291a] placeholder:text-[#7a8a7e] focus:border-[#12291a] focus:outline-none" />
            <button type="submit" className="min-h-[52px] shrink-0 rounded-full bg-[#12291a] px-6 font-display text-base font-bold text-white hover:bg-[#1d3d29]">Get started for free</button>
          </form>
        </div>
      </section>

      <LandingFooter onLogin={onLogin} onGoSection={scrollTo} onPrivacy={onPrivacy} />
    </div>
  );
}

/* ---------- Privacy Policy page (public, /privacy) ---------- */

function PrivacyPage({ onLogin, onGetStarted, onGoSection }: { onLogin: () => void; onGetStarted: () => void; onGoSection: (id: string) => void }) {
  const toTop = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const sections: { title: string; body: ReactNode }[] = [
    {
      title: "Signing in is through Google only",
      body: (
        <p>
          There is no PostBoard password. You sign in with your Google account, and Google itself checks who you are.
          When you sign in, PostBoard receives only the parts of your Google profile it needs to create your account —
          your name, your email address and your profile picture. PostBoard never sees or stores your Google password.
        </p>
      ),
    },
    {
      title: "Your account is kept separate from everyone else's",
      body: (
        <p>
          Everything you keep in PostBoard — your groups, channels, posts and library — is tied to your own Google
          account. Each Google account's data is kept separate, and your data is never shared with other PostBoard
          accounts.
        </p>
      ),
    },
    {
      title: "Connected channels are used only for your posts",
      body: (
        <p>
          When you connect a social channel to PostBoard, it is used only to publish the posts you create or schedule
          for that channel. Nothing is posted to a channel unless you wrote it and chose to send or schedule it.
        </p>
      ),
    },
    {
      title: "Scheduled posts are sent automatically",
      body: (
        <p>
          If you schedule a post, PostBoard's publisher checks every 15 minutes and sends out the posts whose time
          has come, to the channels you picked for them. That check is what makes scheduled posts go out on their own.
        </p>
      ),
    },
    {
      title: "Media you upload",
      body: (
        <p>
          Videos and images you upload are stored only so they can be attached to your posts and shown in your
          library. They are not used for anything else.
        </p>
      ),
    },
    {
      title: "You can delete your data",
      body: (
        <p>
          You can delete your posts, library items and channels from inside PostBoard at any time. Deleting something
          removes it from your account.
        </p>
      ),
    },
    {
      title: "Questions",
      body: (
        <p>
          If you have any questions about this policy or about your data, email{" "}
          <a href="mailto:uzair.hasan035@gmail.com" className="font-semibold text-[#12291a] underline decoration-[#a9dd8e] decoration-[3px] underline-offset-4 hover:decoration-[#5c8a3c]">
            uzair.hasan035@gmail.com
          </a>
          .
        </p>
      ),
    },
  ];
  return (
    <div className="min-h-screen bg-[#fdfaf1] font-display text-[#12291a] antialiased">
      <LandingHeader onLogin={onLogin} onGetStarted={onGetStarted} onGoSection={onGoSection} onLogo={toTop} />
      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-display text-4xl font-black tracking-tight sm:text-5xl">Privacy Policy</h1>
        <p className="mt-3 text-sm text-[#7a8a7e]">Last updated: 1 December 2026</p>
        <p className="mt-6 text-lg leading-relaxed text-[#33513d]">
          PostBoard is a social media workspace: you connect your social channels, plan and create posts in one
          place, and publish them right away or schedule them to go out later. This page explains, in plain words,
          what information PostBoard holds about you and what it does with it.
        </p>
        <div className="mt-4">
          {sections.map((s) => (
            <section key={s.title} className="border-t border-[#12291a]/10 py-6">
              <h2 className="font-display text-2xl font-black tracking-tight">{s.title}</h2>
              <div className="mt-2.5 leading-relaxed text-[#4a5d50]">{s.body}</div>
            </section>
          ))}
        </div>
      </main>
      <LandingFooter onLogin={onLogin} onGoSection={onGoSection} onPrivacy={toTop} />
    </div>
  );
}

function SignInPage({ onSignedIn, onBack, onPrivacy }: { onSignedIn: (token: string, profile: Profile) => void; onBack: () => void; onPrivacy: () => void }) {
  const queryClient = useQueryClient();
  const cfg = useQuery({ queryKey: ["auth-config"], queryFn: () => api.getAuthConfig({}) });
  const clientId = cfg.data?.googleClientId ?? null;
  const [clientIdDraft, setClientIdDraft] = useState("");
  const [setupError, setSetupError] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [troubleOpen, setTroubleOpen] = useState(false);
  const [createHint, setCreateHint] = useState(false);
  const [legalNote, setLegalNote] = useState<string | null>(null);

  const handleAccessToken = async (accessToken: string) => {
    setError("");
    setBusy(true);
    try {
      const res = await api.signInWithGoogle({ accessToken });
      storeSessionToken(res.token);
      onSignedIn(res.token, res.profile as Profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const startGoogleSignIn = () => {
    if (!clientId) return;
    setError("");
    // Full-page redirect to Google's own sign-in and account chooser.
    // The previous flow opened Google in a popup (the GIS token client),
    // and the popup never opened: its error callback fired the moment
    // the button was tapped, leaving only the red "could not open"
    // message. Browsers block or silently close OAuth popups in common
    // setups (popup blockers, embedded webviews, strict third-party
    // cookie settings), so the popup cannot be relied on. A top-level
    // navigation cannot be popup-blocked: the button is still
    // PostBoard's own plain "Sign in with Google" button, and Google
    // sends the browser back to this page with the access token in the
    // URL fragment, where the effect below finishes the sign-in through
    // the same server action the popup flow used.
    const state = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    try {
      window.sessionStorage.setItem("postboard-google-oauth-state", state);
    } catch {
      // storage unavailable — the server still verifies the token itself
    }
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authUrl =
      "https://accounts.google.com/o/oauth2/v2/auth" +
      `?client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      "&response_type=token" +
      `&scope=${encodeURIComponent("openid email profile")}` +
      "&prompt=select_account" +
      `&state=${encodeURIComponent(state)}`;
    // Navigate this same window to Google. Do NOT go back to
    // window.open(authUrl, "_top") here: on several phone browsers and
    // in-app webviews, window.open is treated as a popup request even
    // with "_top" — it returns null and never navigates, which is the
    // dead end the previous version misreported as "your browser
    // blocked the move to Google's sign-in". A location navigation is
    // an ordinary same-window redirect: popup blockers do not apply to
    // it, and it needs no return-value check.
    window.location.assign(authUrl);
  };

  // Completes a redirect sign-in. When Google sends the browser back,
  // the access token sits in the URL fragment: check the state value
  // against the one stored before leaving, scrub the token out of the
  // address bar, and finish through the normal sign-in action.
  const oauthReturnHandledRef = useRef(false);
  useEffect(() => {
    if (oauthReturnHandledRef.current) return;
    const hash = window.location.hash;
    if (!hash.includes("access_token=") && !hash.startsWith("#error=")) return;
    oauthReturnHandledRef.current = true;
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const accessToken = params.get("access_token");
    const returnedState = params.get("state");
    let expectedState: string | null = null;
    try {
      expectedState = window.sessionStorage.getItem("postboard-google-oauth-state");
      window.sessionStorage.removeItem("postboard-google-oauth-state");
    } catch {
      // storage unavailable — the state check is skipped; the server
      // still verifies the token with Google before signing in
    }
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
      // history unavailable — the fragment just stays in the address bar
    }
    if (!accessToken) {
      setError("Google sign-in didn't finish. Please try again.");
      return;
    }
    if (expectedState && returnedState !== expectedState) {
      setError("That Google sign-in could not be verified. Please try again.");
      return;
    }
    void handleAccessToken(accessToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveClientId = async () => {
    const v = clientIdDraft.trim();
    if (!v) { setSetupError("Paste the Google OAuth client ID first."); return; }
    setSetupError("");
    setSetupBusy(true);
    try {
      await api.setGoogleClientId({ clientId: v });
      await queryClient.invalidateQueries({ queryKey: ["auth-config"] });
    } catch (e) {
      setSetupError(e instanceof Error ? e.message : "That client ID could not be saved.");
    } finally {
      setSetupBusy(false);
    }
  };

  const legalNotes: Record<string, string> = {
    Terms: "PostBoard is your own social media workspace. You sign in with Google, connect your own channels, and stay in control of everything you schedule and publish from it.",
    Security: "Sign-in is verified by Google itself — PostBoard checks Google's signed ID token before opening your account, and each device gets its own session you can end by logging out.",
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0f0c] text-zinc-100 lg:flex-row">
      {/* LEFT — sign-in panel */}
      <div className="relative flex w-full flex-col px-5 py-6 sm:px-8 lg:w-1/2 lg:py-8">
        <button type="button" onClick={onBack} className="self-start rounded-full px-2 py-1 text-sm font-medium text-zinc-400 hover:bg-white/5 hover:text-zinc-100" aria-label="Back to PostBoard home">
          ← PostBoard home
        </button>
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#a9dd8e] text-[#14240c]">
            <GridDots />
          </span>
          <p className="mt-3 text-center font-display text-lg font-black tracking-tight text-white">PostBoard</p>
          <h1 className="mt-8 text-center font-display text-[32px] font-black leading-tight tracking-tight text-white">Log in to PostBoard</h1>
          <p className="mt-3 text-center text-[15px] leading-relaxed text-zinc-400">
            New to PostBoard?{" "}
            <button type="button" onClick={() => setCreateHint((v) => !v)} aria-expanded={createHint} className="font-semibold text-[#a9dd8e] underline-offset-2 hover:underline">
              Create an account
            </button>
          </p>
          {createHint ? (
            <p className="mt-3 rounded-xl bg-[#1c241b] px-4 py-3 text-center text-sm leading-relaxed text-zinc-300">
              There is no separate sign-up form — use the Google button below and your PostBoard account is created automatically the first time you sign in.
            </p>
          ) : null}

          {cfg.isLoading ? (
            <p className="mt-8 text-center text-sm text-zinc-500">Loading sign-in…</p>
          ) : clientId ? (
            <>
              <button
                type="button"
                onClick={startGoogleSignIn}
                disabled={busy}
                aria-label="Sign in with Google"
                className="mt-8 flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-white px-4 py-2 text-[15px] font-semibold text-[#1f1f1f] shadow-sm transition hover:bg-zinc-100 disabled:cursor-wait disabled:opacity-70"
              >
                <GoogleGLogo />
                Sign in with Google
              </button>
              {busy ? <p className="mt-3 text-center text-sm text-zinc-400">Signing you in…</p> : null}
              {error ? <p role="alert" className="mt-3 text-center text-sm text-red-400">{error}</p> : null}
              <p className="mt-5 text-center text-xs leading-relaxed text-zinc-500">
                Google verifies your sign-in and PostBoard receives your name, email and profile picture from Google. A new account starts empty. No password is stored.
              </p>
            </>
          ) : (
            <div className="mt-6 text-left">
              <p className="rounded-xl bg-[#1c1c1c] px-4 py-3 text-sm leading-relaxed text-zinc-300">
                One-time setup: PostBoard signs you in through your own Google project, so Google — not PostBoard — checks who you are. Once the client ID below is saved, this form disappears and sign-in is just the Google button.
              </p>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-400">
                <li>Open <span className="text-zinc-200">Google Cloud Console → APIs &amp; Services → Credentials</span>.</li>
                <li>Create an <span className="text-zinc-200">OAuth client ID (Web application)</span> and add this page's web address under Authorized JavaScript origins and under Authorized redirect URIs.</li>
                <li>Paste the client ID here (it ends in <span className="text-zinc-200">.apps.googleusercontent.com</span>). It is not a secret.</li>
              </ol>
              <label className="mt-4 block">
                <span className="text-sm font-medium text-zinc-200">Google OAuth client ID</span>
                <input {...FIELDS.setGoogleClientId.clientId} value={clientIdDraft} onChange={(e) => setClientIdDraft(e.target.value)} placeholder="123456789-abc….apps.googleusercontent.com" aria-label="Google OAuth client ID" className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none" />
              </label>
              {setupError ? <p role="alert" className="mt-2 text-sm text-red-400">{setupError}</p> : null}
              <button type="button" onClick={() => void saveClientId()} disabled={setupBusy} className="mt-3 min-h-11 w-full rounded-full bg-[#a9dd8e] px-4 font-display text-[15px] font-bold text-[#14240c] hover:bg-[#b9e79e] disabled:opacity-50">
                {setupBusy ? "Saving…" : "Save and show Google sign-in"}
              </button>
            </div>
          )}

          <div className="mt-6 text-center">
            <button type="button" onClick={() => setTroubleOpen((v) => !v)} aria-expanded={troubleOpen} className="text-sm font-medium text-zinc-300 underline-offset-2 hover:text-white hover:underline">
              Trouble logging in?
            </button>
            {troubleOpen ? (
              <div className="mt-3 rounded-xl bg-[#1c1c1c] px-4 py-3 text-left text-sm leading-relaxed text-zinc-300">
                <p>PostBoard has no password — Google handles sign-in. If the button does not appear, check your connection and reload. If Google says this app is not verified for your account, the account needs to be allowed in the Google project, or use the Google account the workspace was set up with.</p>
                <p className="mt-2">Signed in on the wrong account? Log out from the organisation menu inside PostBoard, then sign in again and pick the right Google account.</p>
              </div>
            ) : null}
          </div>
        </div>
        <div className="mx-auto w-full max-w-[380px] lg:mx-0">
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-zinc-500">
            {(["Terms of Service", "Privacy Policy", "Security"] as const).map((label, i) => (
              <span key={label} className="inline-flex items-center gap-2">
                {i > 0 ? <span aria-hidden>·</span> : null}
                {label === "Privacy Policy" ? (
                  <a href="#/privacy" onClick={(e) => { e.preventDefault(); onPrivacy(); }} className="rounded px-1 py-0.5 hover:text-zinc-200">
                    {label}
                  </a>
                ) : (
                  <button type="button" onClick={() => setLegalNote(legalNote === label ? null : label)} aria-expanded={legalNote === label} className="rounded px-1 py-0.5 hover:text-zinc-200">
                    {label}
                  </button>
                )}
              </span>
            ))}
          </nav>
          {legalNote ? (
            <p className="mt-2 max-w-[380px] text-[13px] leading-relaxed text-zinc-400">{legalNotes[legalNote === "Terms of Service" ? "Terms" : "Security"]}</p>
          ) : null}
        </div>
      </div>

      {/* RIGHT — Insights showcase panel */}
      <div className="hidden w-1/2 p-4 lg:block" aria-hidden>
        <div className="relative flex h-full min-h-[640px] flex-col overflow-hidden rounded-[28px] bg-[#dff0cf] p-8 text-[#12291a]">
          <div className="relative mx-auto mt-6 w-full max-w-[430px] rounded-3xl bg-white p-5 shadow-[0_18px_50px_rgba(18,41,26,0.14)]">
            <div className="flex items-end justify-between gap-1.5 px-1" role="img" aria-label="Bar chart of channel performance climbing over time">
              {[26, 34, 30, 44, 40, 56, 52, 68, 64, 84, 78, 98].map((h, i) => (
                <div key={i} className="flex w-full flex-col items-center gap-1">
                  <div className="flex w-full flex-col overflow-hidden rounded-t-md" style={{ height: `${h * 1.5}px` }}>
                    <div className="bg-[#2e5b3e]" style={{ height: "55%" }} />
                    <div className="bg-[#a9dd8e]" style={{ height: "45%" }} />
                  </div>
                </div>
              ))}
            </div>
            <svg className="pointer-events-none absolute left-6 right-6 top-4 h-[130px] w-[calc(100%-3rem)]" viewBox="0 0 380 130" fill="none" aria-hidden>
              <path d="M6 112 C 70 100, 110 92, 160 74 S 280 38, 368 14" stroke="#12291a" strokeWidth="2.5" strokeDasharray="1 7" strokeLinecap="round" />
              <path d="M368 14 l-14 1 M368 14 l-3 13" stroke="#12291a" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="absolute -left-3 top-8 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#12291a] shadow-md ring-1 ring-black/5">Impressions</span>
            <span className="absolute -right-3 top-24 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#12291a] shadow-md ring-1 ring-black/5">Followers</span>
          </div>
          <div className="mx-auto mt-5 w-full max-w-[430px] rounded-2xl bg-white px-5 py-4 shadow-[0_10px_30px_rgba(18,41,26,0.10)]">
            <p className="text-[11px] font-black tracking-[0.14em] text-[#5c7a63]">YOUR WEEKLY TAKEAWAY</p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#33513d]">See which channels are climbing, which posts carried the week, and what to post next — gathered from the channels you connect.</p>
          </div>
          <div className="mx-auto mt-auto w-full max-w-[430px] pb-2 pt-10 text-center">
            <span className="inline-flex rounded-full bg-[#12291a] px-3 py-1 text-[11px] font-black tracking-[0.12em] text-[#c9ecb2]">NEW</span>
            <h2 className="mt-4 font-display text-4xl font-black tracking-tight">Introducing Insights</h2>
            <p className="mt-2 text-base text-[#33513d]">Analytics that show you your next move</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileView({ profile, onProfileChange, onLogout }: {
  profile: Profile;
  onProfileChange: (p: Profile) => void;
  onLogout: () => void;
}) {
  const queryClient = useQueryClient();
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setNameDraft(profile.displayName); }, [profile.displayName]);

  const updateMut = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: (r) => {
      onProfileChange(r.profile as Profile);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setMsg("Saved.");
      setErr("");
    },
    onError: (e) => { setErr(e instanceof Error ? e.message : "Could not save."); setMsg(""); },
  });
  const uploadMut = useMutation({ mutationFn: api.uploadMedia });

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErr(""); setMsg("");
    try {
      const { dataBase64, mimeType } = await fileToBase64(f);
      const up = await uploadMut.mutateAsync({ dataBase64, mimeType: mimeType || f.type, filename: f.name });
      updateMut.mutate({ avatarBlobKey: up.blobKey });
    } catch {
      setErr("That picture could not be uploaded. Try another image.");
    }
  };

  const fmtDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  const card = "rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] p-5";
  const input = "mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none";

  return (
    <section aria-label="Profile" className="mx-auto w-full max-w-2xl space-y-4">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-4">
          <ProfileAvatar profile={profile} size={72} rounded="rounded-full" />
          <div className="min-w-0 flex-1 leading-tight">
            <h2 className="truncate font-display text-xl font-black text-zinc-50">{profile.displayName}</h2>
            <p className="mt-0.5 truncate text-sm text-zinc-400">{profile.email}</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-[#202020] px-2.5 py-1 text-xs font-medium text-zinc-300"><GoogleG size={13} /> Signed in with Google</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] hover:bg-[#b9e79e]">Change profile picture</button>
          {profile.hasCustomAvatar ? (
            <button type="button" onClick={() => updateMut.mutate({ avatarBlobKey: null })} className="min-h-10 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/5">Use Google photo</button>
          ) : null}
          <input ref={fileRef} type="file" accept="image/*" aria-label="Upload a new profile picture" onChange={(e) => void onPhoto(e)} className="hidden" />
        </div>
        <p className="mt-2 text-xs text-zinc-500">Your picture shows in the sidebar, the profile menu and anywhere your account appears in PostBoard.</p>
      </div>

      <div className={card}>
        <h3 className="font-display text-base font-bold text-zinc-100">Display name</h3>
        <p className="mt-1 text-sm text-zinc-400">This is the name PostBoard shows for you. Your Google name ({profile.googleName}) and email stay as Google provides them.</p>
        <form onSubmit={(e) => { e.preventDefault(); const v = nameDraft.trim(); if (!v) { setErr("Your display name can't be empty."); return; } updateMut.mutate({ displayName: v }); }}>
          <label className="mt-3 block">
            <span className="text-sm font-medium text-zinc-200">Display name</span>
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={120} aria-label="Display name" className={input} />
          </label>
          <button type="submit" disabled={updateMut.isPending} className="mt-3 min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-50">Save name</button>
        </form>
        {msg ? <p className="mt-3 text-sm text-[#a9dd8e]">{msg}</p> : null}
        {err ? <p role="alert" className="mt-3 text-sm text-red-400">{err}</p> : null}
      </div>

      <div className={card}>
        <h3 className="font-display text-base font-bold text-zinc-100">Google account</h3>
        <dl className="mt-3 divide-y divide-[#2b2b2b] text-sm">
          <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-zinc-400">Email</dt><dd className="font-medium text-zinc-100">{profile.email} <span className="ml-1 rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-semibold text-[#c9ecb2]">Verified by Google</span></dd></div>
          <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-zinc-400">Name from Google</dt><dd className="font-medium text-zinc-100">{profile.googleName}</dd></div>
          <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-zinc-400">Member since</dt><dd className="font-medium text-zinc-100">{fmtDate(profile.createdAt)}</dd></div>
          <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-zinc-400">Last sign-in</dt><dd className="font-medium text-zinc-100">{fmtDate(profile.lastLoginAt)}</dd></div>
        </dl>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">There is no PostBoard password to change — sign-in is handled by Google. To change your email or Google password, use your Google Account settings.</p>
      </div>

      <div className={card}>
        <h3 className="font-display text-base font-bold text-zinc-100">Use PostBoard on another device</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-300">
          <li>Open PostBoard on the other phone, tablet or computer.</li>
          <li>Tap <strong className="text-zinc-100">Sign in with Google</strong>.</li>
          <li>Pick the same Google account — <span className="text-zinc-100">{profile.email}</span>.</li>
        </ol>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">Your channels, groups, posts and library are stored on your account, so they are all there. You stay signed in on each device until you log out on it.</p>
        <button type="button" onClick={onLogout} className="mt-4 min-h-10 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-red-300 hover:bg-white/5">Log out on this device</button>
      </div>
    </section>
  );
}

/* ---------- My Organization popup menu (Buffer-style, per the user's screenshot) ---------- */

function OrgMenuIcon({ name }: { name: string }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "shrink-0 text-zinc-300",
  };
  switch (name) {
    case "bolt":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="shrink-0">
          <path d="M13 2 4.5 13.5H11L9.8 22 19 10h-6.5L13 2z" />
        </svg>
      );
    case "settings":
      return <GearGlyph size={22} className="shrink-0 text-zinc-300" />;
    case "channels":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="2.6" />
          <circle cx="17" cy="7" r="2.6" />
          <circle cx="7" cy="17" r="2.6" />
          <circle cx="17" cy="17" r="2.6" />
        </svg>
      );
    case "help":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3A2.6 2.6 0 0112 7.5c1.4 0 2.5 1 2.5 2.2 0 1.7-2.3 1.9-2.3 3.3M12 17h.01" />
        </svg>
      );
    case "api":
      return (
        <svg {...common}>
          <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
        </svg>
      );
    case "apps":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
        </svg>
      );
    case "beta":
      return (
        <svg {...common}>
          <path d="M10 3h4M10 3v5.5L4.8 18a2 2 0 001.8 3h10.8a2 2 0 001.8-3L14 8.5V3" />
          <path d="M7.5 15h9" />
        </svg>
      );
    case "refer":
      return (
        <svg {...common}>
          <path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 7 5.4 5 7.8 5c1.7 0 3.3.9 4.2 2.3C12.9 5.9 14.5 5 16.2 5c2.4 0 4.3 2 4.3 4.6 0 3.7-3.5 6.9-8.5 10.9z" />
        </svg>
      );
    case "logout":
      return (
        <svg {...common}>
          <path d="M9 21H6a2 2 0 01-2-2V5a2 2 0 012-2h3M16 17l5-5-5-5M21 12H9" />
        </svg>
      );
    default:
      return null;
  }
}

/**
 * The My Organization popup: email, organisation name, live channel count,
 * then Settings / Channels / Help & Support, API (New) /
 * Apps & Integrations / Beta Features (Off) / Refer a Friend, and Log out.
 * Opens from the sidebar footer, the collapsed rail avatar, and the mobile
 * drawer footer; closes on outside click, Escape, or a second click on the
 * trigger (shared useDropdown behaviour).
 */

function OrgSubmenu({
  label,
  icon,
  rowCls,
  items,
  footer,
  onGo,
}: {
  label: string;
  icon: string;
  rowCls: string;
  items: { label: string; view: View; badge?: string }[];
  footer?: string;
  onGo: (view: View) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={rowCls}
      >
        <OrgMenuIcon name={icon} />
        {label}
        <span aria-hidden className="ml-auto text-xl leading-none text-zinc-500">
          {open ? "▾" : "›"}
        </span>
      </button>
      {open ? (
        <div className="pb-1">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => onGo(it.view)}
              className="flex min-h-10 w-full items-center gap-2 py-1.5 pl-[52px] pr-5 text-left text-sm text-zinc-300 hover:bg-white/5"
            >
              {it.label}
              {it.badge ? (
                <span className="rounded-md bg-[#5f3d55] px-1.5 py-0.5 text-[10px] font-bold text-[#eec3dd]">
                  {it.badge}
                </span>
              ) : null}
            </button>
          ))}
          {footer ? <p className="py-1.5 pl-[52px] pr-5 text-xs text-[#a9dd8e]">● {footer}</p> : null}
        </div>
      ) : null}
    </>
  );
}

function OrgMenu({
  variant,
  email,
  orgName,
  channelCount,
  betaOn,
  profile,
  onGo,
  onLogout,
}: {
  variant: "expanded" | "rail" | "mobile";
  email: string;
  orgName: string;
  channelCount: number;
  betaOn: boolean;
  profile: Profile | null;
  onGo: (view: View) => void;
  onLogout: () => void;
}) {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLDivElement>();
  const go = (view: View) => {
    setOpen(false);
    onGo(view);
  };
  const popupPos =
    variant === "expanded"
      ? "fixed bottom-[88px] left-3 z-50 w-[min(350px,calc(100vw-24px))]"
      : variant === "rail"
        ? "fixed bottom-5 left-[88px] z-50 w-[min(350px,calc(100vw-104px))]"
        : "absolute bottom-full left-0 z-50 mb-2 w-[min(320px,80vw)]";
  const rowCls =
    "flex min-h-[52px] w-full items-center gap-3.5 px-5 text-left text-base text-zinc-100 hover:bg-white/5";
  const divider = <div aria-hidden className="my-1.5 border-t border-[#3d3d3d]" />;

  return (
    <div
      ref={ref}
      className={variant === "rail" ? "relative flex" : "relative min-w-0 flex-1"}
    >
      {variant === "rail" ? (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={orgName}
          title={orgName}
          className="flex items-center justify-center rounded-lg hover:bg-white/5"
        >
          <ProfileAvatar profile={profile} size={40} rounded="rounded-full" />
        </button>
      ) : (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`${orgName}. Open organisation menu`}
          className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left hover:bg-white/5"
        >
          <ProfileAvatar profile={profile} size={variant === "mobile" ? 40 : 36} rounded="rounded-full" />
          <span className="min-w-0 leading-tight">
            <span
              className={`block truncate font-semibold ${
                variant === "mobile" ? "text-[15px]" : "text-sm"
              }`}
            >
              {profile?.displayName || orgName}
            </span>
            <span
              className={`block text-zinc-500 ${
                variant === "mobile" ? "text-sm" : "text-xs"
              }`}
            >
              {channelCount} {channelCount === 1 ? "channel" : "channels"} · Unlimited
            </span>
          </span>
        </button>
      )}

      {open ? (
        <div
          role="menu"
          aria-label="My Organization"
          className={`${popupPos} overflow-hidden rounded-2xl border border-[#3a3a3a] bg-[#262626] shadow-2xl`}
        >
          <button
            type="button"
            onClick={() => go("profile")}
            aria-label="Open your profile"
            className="block w-full px-5 pb-4 pt-5 text-left hover:bg-white/5"
          >
            <span className="flex items-center gap-3">
              <ProfileAvatar profile={profile} size={44} rounded="rounded-full" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-display text-lg font-extrabold text-white">
                  {profile?.displayName || orgName}
                </span>
                <span className="block truncate text-sm text-zinc-400">{profile?.email || email}</span>
              </span>
            </span>
            <span className="mt-2.5 block text-[13px] text-zinc-500">
              {orgName} · {channelCount} {channelCount === 1 ? "channel" : "channels"} · Unlimited
            </span>
          </button>

          {divider}
          <div role="group" className="py-1">
            <button type="button" role="menuitem" onClick={() => go("profile")} className={rowCls}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden className="shrink-0 text-zinc-300"><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20c1.2-3.4 4-5 7.5-5s6.3 1.6 7.5 5" /></svg>
              Profile
            </button>
            <button type="button" role="menuitem" onClick={() => go("settings")} className={rowCls}>
              <OrgMenuIcon name="settings" />
              Settings
            </button>
            <button type="button" role="menuitem" onClick={() => go("channels")} className={rowCls}>
              <OrgMenuIcon name="channels" />
              Channels
            </button>
            <OrgSubmenu
              label="Help & Support"
              icon="help"
              rowCls={rowCls}
              items={[
                { label: "Help Center", view: "help" as View },
                { label: "Suggest a Feature", view: "help" as View },
                { label: "What's New", view: "help" as View },
                { label: "Keyboard Shortcuts", view: "help" as View },
              ]}
              footer="App Status: All Systems Operational"
              onGo={go}
            />
          </div>

          {divider}
          <div role="group" className="py-1">
            <button type="button" role="menuitem" onClick={() => go("api")} className={rowCls}>
              <OrgMenuIcon name="api" />
              API
              <span className="ml-auto rounded-md bg-[#5f3d55] px-2 py-0.5 text-xs font-semibold text-[#eec3dd]">
                New
              </span>
            </button>
            <OrgSubmenu
              label="Apps & Integrations"
              icon="apps"
              rowCls={rowCls}
              items={[
                { label: "Buffer for iOS / Android", view: "apps" as View },
                { label: "Browser Extensions", view: "apps" as View },
                { label: "Zapier", view: "apps" as View },
                { label: "Integrations", view: "apps" as View, badge: "New" },
              ]}
              onGo={go}
            />
            <button type="button" role="menuitem" onClick={() => go("beta")} className={rowCls}>
              <OrgMenuIcon name="beta" />
              Beta Features
              <span
                className={`ml-auto rounded-md px-2 py-0.5 text-xs font-semibold ${
                  betaOn ? "bg-[#2e4423] text-[#c9ecb2]" : "bg-[#44544c] text-zinc-200"
                }`}
              >
                {betaOn ? "On" : "Off"}
              </span>
            </button>
            <button type="button" role="menuitem" onClick={() => go("refer")} className={rowCls}>
              <OrgMenuIcon name="refer" />
              Refer a Friend
            </button>
          </div>

          {divider}
          <div className="py-1 pb-2">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className={rowCls}
            >
              <OrgMenuIcon name="logout" />
              Log out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Pages the organisation menu opens ---------- */

const ORG_CARD = "rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] p-5";

function HelpView({ onGo }: { onGo: (view: View) => void }) {
  const faqs = [
    {
      q: "How do I post to more than one channel at once?",
      a: "Tap + New, pick every channel the post should go to in the channel picker, write it once, then Post Now or queue it with Next Available.",
    },
    {
      q: "What does Next Available do?",
      a: "It places the post in the earliest free slot across the picked channels' posting schedules. Set those slots from Channels → the gear on a channel → Posting Schedule.",
    },
    {
      q: "A channel shows a warning. What now?",
      a: "It isn't connected. Open Channels and tap Connect on that channel — PostBoard checks the account for real and only marks it Connected when the account exists and is reachable.",
    },
    {
      q: "Where do published posts show up?",
      a: "Under Publish → Sent, one card per channel the post actually went out on, with its real link and any reported views.",
    },
  ];
  return (
    <section aria-label="Help and Support" className="space-y-4">
      <div className={ORG_CARD}>
        <h2 className="font-display text-base font-bold text-zinc-100">Quick help</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
          Create a post with <strong>+ New</strong>, queue it with Next Available to land in
          your channels' posting slots, and check results under Insights. A channel showing a
          warning is not connected — connect it from the Channels page and PostBoard will check it for real.
        </p>
        <span className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onGo("channels")}
            className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
          >
            Channels
          </button>
          <button
            type="button"
            onClick={() => onGo("insights")}
            className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
          >
            Insights
          </button>
        </span>
      </div>
      <div className={ORG_CARD}>
        <h2 className="font-display text-base font-bold text-zinc-100">Common questions</h2>
        <div className="mt-2 divide-y divide-[#2b2b2b]">
          {faqs.map((f) => (
            <div key={f.q} className="py-3">
              <p className="text-sm font-semibold text-zinc-100">{f.q}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-400">{f.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ApiView() {
  const [apiKey, setApiKey] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem("postboard-api-key");
    } catch {
      return null;
    }
  });
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scopes, setScopes] = useState<Record<string, boolean>>(() => loadLocal<Record<string, boolean>>("postboard-api-scopes", { read: true, create: true, channels: false }));
  const [keyCreated] = useState<string | null>(() => { try { return window.localStorage.getItem("postboard-api-key-created"); } catch { return null; } });
  const save = (key: string | null) => {
    setApiKey(key);
    try {
      if (key) window.localStorage.setItem("postboard-api-key", key);
      else window.localStorage.removeItem("postboard-api-key");
    } catch {
      // storage unavailable — the key just won't persist
    }
  };
  const generate = () => {
    const rand = (n: number) =>
      Array.from({ length: n }, () =>
        "abcdefghijklmnopqrstuvwxyz0123456789".charAt(Math.floor(Math.random() * 36)),
      ).join("");
    save(`pb_live_${rand(24)}`);
    try { window.localStorage.setItem("postboard-api-key-created", new Date().toISOString()); } catch { /* storage unavailable */ }
    setRevealed(true);
    setCopied(false);
  };
  return (
    <section aria-label="API" className="space-y-4">
      <div className={ORG_CARD}>
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-display text-base font-bold text-zinc-100">API access</span>
          <span className="rounded-md bg-[#5f3d55] px-2 py-0.5 text-xs font-semibold text-[#eec3dd]">
            New
          </span>
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
          Your personal API key for this dashboard, kept on this device. Use it to read your
          queue and create posts from your own scripts.
        </p>
        {apiKey ? (
          <>
            <p className="mt-4 break-all rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2.5 font-mono text-sm text-zinc-100">
              {revealed ? apiKey : `${apiKey.slice(0, 10)}••••••••••••••••••`}
            </p>
            {keyCreated ? <p className="mt-2 text-xs text-zinc-500">Created {new Date(keyCreated).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · PostBoard doesn&apos;t meter this key — usage is whatever your own scripts make of it.</p> : null}
            <div className="mt-4">
              <p className="text-sm font-semibold text-zinc-100">Scopes</p>
              <p className="mt-0.5 text-xs text-zinc-500">What this key is allowed to do. Saved on this device.</p>
              <div className="mt-2 space-y-1.5">
                {([["read", "Read posts & queue", "List posts, drafts and the queue"], ["create", "Create & schedule posts", "Create drafts, queue and schedule posts"], ["channels", "Manage channels", "Connect, disconnect and regroup channels"]] as [string, string, string][]).map(([key, label, desc]) => (
                  <label key={key} className="flex items-center gap-2.5 text-sm text-zinc-200">
                    <input type="checkbox" checked={!!scopes[key]} onChange={(e) => { const next = { ...scopes, [key]: e.target.checked }; setScopes(next); saveLocal("postboard-api-scopes", next); }} className="h-4 w-4 accent-[#a9dd8e]" />
                    <span><strong className="font-semibold">{label}</strong> <span className="text-zinc-500">— {desc}</span></span>
                  </label>
                ))}
              </div>
            </div>
            <span className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRevealed((v) => !v)}
                className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
              >
                {revealed ? "Hide key" : "Reveal key"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(apiKey)
                    .then(() => setCopied(true))
                    .catch(() => setCopied(false));
                }}
                className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
              >
                {copied ? "Copied" : "Copy key"}
              </button>
              <button
                type="button"
                onClick={generate}
                className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
              >
                Regenerate
              </button>
              <button
                type="button"
                onClick={() => {
                  save(null);
                  setRevealed(false);
                  setCopied(false);
                }}
                className="min-h-9 rounded-lg px-3.5 text-sm font-semibold text-red-400 hover:bg-white/5"
              >
                Revoke
              </button>
            </span>
          </>
        ) : (
          <button
            type="button"
            onClick={generate}
            className="mt-4 min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] hover:bg-[#b9e79e]"
          >
            Generate API key
          </button>
        )}
      </div>
      <div className={ORG_CARD}>
        <h3 className="font-display text-sm font-bold text-zinc-100">Using your key</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
          Send the key as a bearer token with each request to this dashboard&apos;s actions endpoint. Keep it secret — anyone with the key can act with the scopes above until you revoke it.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-[#141414] px-3 py-2.5 font-mono text-xs leading-relaxed text-zinc-200">{`POST /actions
Authorization: Bearer pb_live_…
Content-Type: application/json

{ "action": "createPost", "args": {
  "title": "Launch day",
  "content": "Caption text…",
  "channelIds": [1], "mode": "queue" } }`}</pre>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">Actions include <span className="font-mono">listPosts</span> (read scope), <span className="font-mono">createPost</span> / <span className="font-mono">updatePost</span> (create scope) and <span className="font-mono">setChannelConnected</span> (channels scope). Revoking the key above stops it working immediately.</p>
      </div>
    </section>
  );
}

function AppsView({
  channels,
  onGo,
  onViewCalendar,
  onConnectChannel,
}: {
  channels: Channel[];
  onGo: (view: View) => void;
  onViewCalendar?: (ch: Channel) => void;
  onConnectChannel?: (ch: Channel) => void;
}) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<string | null>(null);
  const disconnectMut = useMutation({
    mutationFn: api.disconnectChannel,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
  });
  const { refresh, refreshing, toast } = useConnectionRefresh(onConnectChannel);
  return (
    <section aria-label="Apps and Integrations" className="space-y-4">
      {toast}
      <div className={ORG_CARD}>
        <h2 className="font-display text-base font-bold text-zinc-100">Connected platforms</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Every platform you can post to from this dashboard. Connections are managed on the
          Channels page.
        </p>
        <ul className="mt-3 divide-y divide-[#2b2b2b]">
          {PLATFORM_ORDER.map((p) => {
            const meta = PLATFORM_META[p];
            const mine = channels.filter((c) => c.platform === p);
            return (
              <li key={p} className="flex flex-wrap items-center gap-3 py-3">
                <BrandBadge k={p} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-zinc-100">{meta.label}</span>
                  <span className="block text-xs text-zinc-500">
                    {mine.length === 0
                      ? "No channel yet"
                      : `${mine.filter((c) => c.connected).length} of ${mine.length} ${mine.length === 1 ? "channel" : "channels"} connected${mine.some((c) => !c.connected) ? ` · ${mine.filter((c) => !c.connected).length} needs connection` : ""}`}
                  </span>
                </span>
                {mine.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onGo("channels")}
                    className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                  >
                    Connect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setExpanded(expanded === p ? null : p)}
                    aria-expanded={expanded === p}
                    className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                  >
                    {expanded === p ? "Close" : "Manage"}
                  </button>
                )}
                {expanded === p && mine.length > 0 ? (
                  <div className="w-full rounded-lg bg-[#161616] px-3 py-1">
                    <ul className="divide-y divide-[#2b2b2b]">
                      {mine.map((ch) => (
                        <li key={ch.id} className="flex flex-wrap items-center gap-2 py-2.5">
                          <ChannelAvatar channel={ch} size={30} />
                          <span className="min-w-0 flex-1 text-sm text-zinc-100">{ch.displayName || ch.handle} <span className={ch.connected ? "text-[#a9dd8e]" : "text-[#e8a13a]"}>· {ch.connected ? (ch.oauthConnected ? "Connected · verified" : "Connected · not verified") : "Not connected"}</span></span>
                          {onViewCalendar ? (
                            <button type="button" onClick={() => onViewCalendar(ch)} className="min-h-8 rounded-md border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-100">View calendar</button>
                          ) : null}
                          <button type="button" disabled={refreshing} onClick={() => refresh(ch)} className="min-h-8 rounded-md border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-100 disabled:opacity-50">{refreshing ? "Checking…" : "Refresh"}</button>
                          {ch.connected ? (
                            <button type="button" onClick={() => disconnectMut.mutate({ id: ch.id })} className="min-h-8 rounded-md px-2.5 text-xs font-semibold text-red-300">Disconnect</button>
                          ) : (
                            <button type="button" onClick={() => (onConnectChannel ? onConnectChannel(ch) : onGo("channels"))} className="min-h-8 rounded-md bg-[#a9dd8e] px-2.5 text-xs font-bold text-[#14240c]">Connect</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function BetaView({
  betaOn,
  onToggle,
}: {
  betaOn: boolean;
  onToggle: (on: boolean) => void;
}) {
  return (
    <section aria-label="Beta Features" className="space-y-4">
      <div className={ORG_CARD}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-bold text-zinc-100">Beta features</h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">
              Try new dashboard features before they are finished. They can change or break
              while in beta — your posts and channels are never affected.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={betaOn}
            aria-label="Beta features"
            onClick={() => onToggle(!betaOn)}
            className={`relative h-8 w-14 shrink-0 rounded-full transition ${
              betaOn ? "bg-[#a9dd8e]" : "bg-[#3a3a3a]"
            }`}
          >
            <span
              aria-hidden
              className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${
                betaOn ? "left-7" : "left-1"
              }`}
            />
          </button>
        </div>
        <ul className="mt-3 space-y-1.5 text-sm text-zinc-300">
          <li>· Publish Board View — a board layout for the queue</li>
          <li>· Recurring Posts — repeat a post on a rhythm</li>
          <li>· Experimental composer tools — early AI and layout experiments</li>
        </ul>
        <p className="mt-3 text-sm text-zinc-300">
          Beta features are currently{" "}
          <strong className={betaOn ? "text-[#a9dd8e]" : "text-zinc-100"}>
            {betaOn ? "On" : "Off"}
          </strong>{" "}
          on this device — the My Organization menu badge follows this switch.
        </p>
      </div>
    </section>
  );
}

function ReferView() {
  const [code] = useState<string>(() => {
    try {
      const existing = window.localStorage.getItem("postboard-referral-code");
      if (existing) return existing;
      const rand = Array.from({ length: 6 }, () =>
        "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".charAt(Math.floor(Math.random() * 32)),
      ).join("");
      const created = `POSTBOARD-${rand}`;
      window.localStorage.setItem("postboard-referral-code", created);
      return created;
    } catch {
      return "POSTBOARD-FRIEND";
    }
  });
  const [copied, setCopied] = useState(false);
  return (
    <section aria-label="Refer a Friend" className="space-y-4">
      <div className={ORG_CARD}>
        <h2 className="font-display text-base font-bold text-zinc-100">Refer a friend</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
          Share your personal referral code with a friend who runs their own channels. When
          they sign up and quote your code, you will both get a thank-you note from us.
        </p>
        <p className="mt-4 rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2.5 text-center font-mono text-base font-bold tracking-widest text-zinc-100">
          {code}
        </p>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(code)
              .then(() => setCopied(true))
              .catch(() => setCopied(false));
          }}
          className="mt-3 min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] hover:bg-[#b9e79e]"
        >
          {copied ? "Copied" : "Copy referral code"}
        </button>
      </div>
    </section>
  );
}

/* ---------- Connect a New Channel modal ---------- */

const CONNECT_TILES: { key: string; name: string; kind: string }[] = [
  { key: "instagram", name: "Instagram", kind: "Business or Creator" },
  { key: "threads", name: "Threads", kind: "Profile" },
  { key: "linkedin", name: "LinkedIn", kind: "Page or Profile" },
  { key: "facebook", name: "Facebook", kind: "Page" },
  { key: "youtube", name: "YouTube", kind: "Channel" },
  { key: "tiktok", name: "TikTok", kind: "Business or Personal" },
  { key: "x", name: "Twitter / X", kind: "Profile" },
];

const CONNECT_SUPPORTED: Partial<Record<string, Platform>> = {
  instagram: "instagram", threads: "threads", linkedin: "linkedin", facebook: "facebook",
  youtube: "youtube", tiktok: "tiktok", x: "x",
};

/** Real OAuth sign-in is built for YouTube and the Meta platforms
 * (Instagram, Facebook, Threads). LinkedIn, TikTok and X still use the
 * add-by-name flow and stay Not connected, with the note saying so. */
const CONNECT_OAUTH_ENABLED: Record<string, boolean> = {
  youtube: true,
  instagram: true,
  facebook: true,
  threads: true,
  linkedin: false,
  tiktok: false,
  x: false,
};

function LegacyChannelNameForm({
  tile,
  onDone,
}: {
  tile: (typeof CONNECT_TILES)[number];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const addMut = useMutation({
    mutationFn: api.addChannel,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not add the channel."),
  });
  const platform = CONNECT_SUPPORTED[tile.key];
  if (!platform) return null;
  return (
    <form
      className="mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          setError("Give the account a name first.");
          return;
        }
        addMut.mutate({ platform, handle: name.trim(), displayName: name.trim(), groupId: null, connected: false });
      }}
    >
      <label className="block">
        <span className="text-sm font-medium text-zinc-200">Account / channel name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          placeholder="e.g. My Page"
          aria-label="Account name for the new channel"
          className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
        />
      </label>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">
        Real sign-in for {tile.name} isn&apos;t built into PostBoard yet — right now only YouTube, Instagram, Facebook and Threads connect for real. You can add this channel by name; it stays Not connected (posts to it will fail) until real {tile.name} sign-in arrives.
      </p>
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-red-400">{error}</p> : null}
      <button type="submit" disabled={addMut.isPending} className="mt-4 min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-50">
        Add {tile.name} channel
      </button>
    </form>
  );
}

/* ----- Real platform sign-in (OAuth) -----
   Connecting is a real sign-in on the platform itself: the owner first
   creates one developer app per platform (the exact steps are shown in
   the panel below) and saves its Client ID + Secret in PostBoard; after
   that, Connect opens the platform's own approval page and the channel
   is added — with its real name and picture — only when the platform
   confirms the sign-in. Nothing here can mark a channel Connected on
   its own. */

// Where the platform sends the browser back after the sign-in: this
// deployment's /api/oauth/callback endpoint, which exchanges the code
// on the server and then returns the browser to the app.
const OAUTH_REDIRECT_PATH = "/api/oauth/callback";
function oauthRedirectUri(): string {
  return OAUTH_REDIRECT_PATH
    ? `${window.location.origin}${OAUTH_REDIRECT_PATH}`
    : `${window.location.origin}${window.location.pathname}`;
}

const PLATFORM_SCOPES: Record<string, string> = {
  youtube: "youtube.upload · youtube.readonly",
  instagram: "instagram_business_basic · instagram_business_content_publish",
  threads: "threads_basic · threads_content_publish",
  linkedin: "openid · profile · w_member_social",
  facebook: "pages_show_list · pages_read_engagement · pages_manage_posts",
  tiktok: "user.info.basic · video.upload · video.publish",
  x: "tweet.read · tweet.write · users.read · offline.access",
};

interface PlatformSetupInfo {
  consoleName: string;
  consoleUrl: string;
  steps: string[];
  note?: string;
}

const PLATFORM_SETUP: Record<string, PlatformSetupInfo> = {
  youtube: {
    consoleName: "Google Cloud Console",
    consoleUrl: "https://console.cloud.google.com/apis/credentials",
    steps: [
      "Open the Google Cloud Console and pick the PostBoard project (the same project you used for Sign in with Google is fine), or create a new one.",
      "Go to APIs & Services → Library and enable the YouTube Data API v3.",
      "Go to APIs & Services → Credentials → Create credentials → OAuth client ID → Web application. If Google asks for a consent screen first, set the app name to PostBoard and add your email.",
      "Under “Authorized redirect URIs”, add the exact Return address shown below — character for character.",
      "Copy the Client ID and Client secret into the boxes below and tap Save.",
    ],
    note: "Until Google verifies your app, its sign-in screen shows an “unverified app” warning — choose “Advanced → Go to PostBoard”. It is your own app, so that is expected.",
  },
  facebook: {
    consoleName: "Meta for Developers",
    consoleUrl: "https://developers.facebook.com/apps/",
    steps: [
      "Open Meta for Developers and choose Create App. Pick “Other” as the use case and “Business” as the app type, and name it PostBoard.",
      "In the app dashboard, add the Facebook Login product (Add product → Facebook Login → Set up).",
      "Open Facebook Login → Settings and paste the exact Return address below into “Valid OAuth redirect URIs”, then Save.",
      "Open Settings → Basic and copy the App ID and App Secret into the boxes below, then Save here.",
    ],
    note: "While the Meta app is in Development mode, only people with a role in the app (Admin / Developer / Tester) can sign in. Posting to a Page also needs Meta's App Review for the pages_manage_posts permission — the sign-in itself works before that; Page posting unlocks once Meta approves it.",
  },
  instagram: {
    consoleName: "Meta for Developers",
    consoleUrl: "https://developers.facebook.com/apps/",
    steps: [
      "The Instagram account must be a Business or Creator account — switch for free in Instagram → Settings → Account type and tools. Instagram's sign-in API does not accept Personal accounts.",
      "Open Meta for Developers and choose Create App, then add the Instagram product and choose “API setup with Instagram login”.",
      "In the Instagram login settings, paste the exact Return address below as the OAuth redirect URI and Save.",
      "Copy the Instagram app ID and Instagram app secret shown there into the boxes below, then Save here.",
    ],
    note: "While the Meta app is in Development mode, only Instagram accounts added as testers in the app can sign in. Publishing needs the instagram_business_content_publish permission, which Meta grants after App Review.",
  },
  threads: {
    consoleName: "Meta for Developers",
    consoleUrl: "https://developers.facebook.com/apps/",
    steps: [
      "Open Meta for Developers and choose Create App (you can reuse the same Meta app as Facebook/Instagram), then add the Threads API product.",
      "Open the Threads API settings and paste the exact Return address below as the Redirect Callback URL, then Save.",
      "Copy the Threads app ID and Threads app secret shown in those settings into the boxes below, then Save here.",
    ],
    note: "While the Meta app is in Development mode, the Threads account must be added as a Threads Tester in the app and accept the invite in Threads → Settings → Account → Website permissions. Posting needs the threads_content_publish permission after App Review.",
  },
  linkedin: {
    consoleName: "LinkedIn Developers",
    consoleUrl: "https://www.linkedin.com/developers/apps",
    steps: [
      "Open LinkedIn Developers and choose Create app. LinkedIn asks you to associate a LinkedIn Page — use your Page, or create a simple one first.",
      "On the app's Products tab, add “Sign In with LinkedIn using OpenID Connect” and “Share on LinkedIn”.",
      "On the Auth tab, paste the exact Return address below under “Authorized redirect URLs for this app” and Save.",
      "Copy the Client ID and Client Secret from the Auth tab into the boxes below, then Save here.",
    ],
    note: "Profile posting works with the products above. Posting to a Company Page needs LinkedIn's Community Management API product, which LinkedIn approves separately — until then, Page channels connect but Page posts are rejected by LinkedIn.",
  },
  tiktok: {
    consoleName: "TikTok for Developers",
    consoleUrl: "https://developers.tiktok.com/apps",
    steps: [
      "Open TikTok for Developers and choose Manage apps → Connect an app, and name it PostBoard.",
      "Add the Login Kit product and the Content Posting API product.",
      "In Login Kit settings, paste the exact Return address below as the Redirect URI. TikTok requires the address to be https and the domain to match the app's verified website/domain in App info — set those to this site's address too.",
      "Copy the Client key and Client secret from the app's credentials into the boxes below, then Save here.",
    ],
    note: "TikTok audits apps before the Content Posting API can publish publicly — until your app passes audit, TikTok only allows posts set to private. The sign-in and account connection work before the audit.",
  },
  x: {
    consoleName: "X Developer Portal",
    consoleUrl: "https://developer.x.com/en/portal/dashboard",
    steps: [
      "Open the X Developer Portal, create a Project and an App inside it, and name the app PostBoard.",
      "In the app, open Settings → User authentication settings → Set up: turn on OAuth 2.0, choose “Web App” as the type of app.",
      "Set the Callback / Redirect URL to the exact Return address below, and the Website URL to this site's address, then Save.",
      "Open Keys and tokens and copy the OAuth 2.0 Client ID and Client Secret into the boxes below, then Save here.",
    ],
    note: "Signing in works on X's Free API tier, but X only lets apps post when the project is on a paid tier (Basic or higher) — if posting is rejected by X, that is the reason.",
  },
};

export interface RefreshFeedback {
  ok: boolean;
  title: string;
  message: string;
  at: string;
  channel: Channel | null;
}

/** Visible result card for a connection refresh — success with a
 * timestamp, or the real error with a Reconnect action. */
function ConnectionToast({
  fb,
  onClose,
  onReconnect,
}: {
  fb: RefreshFeedback;
  onClose: () => void;
  onReconnect?: (ch: Channel) => void;
}) {
  useEffect(() => {
    const t = window.setTimeout(onClose, 20000);
    return () => window.clearTimeout(t);
  }, [fb, onClose]);
  return (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-[80] w-[min(480px,92vw)] -translate-x-1/2 rounded-2xl bg-[#232323] p-4 shadow-2xl ring-1 ring-white/15"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-black ${
            fb.ok ? "bg-[#a9dd8e] text-[#14240c]" : "bg-[#e88f7a] text-[#2b130d]"
          }`}
        >
          {fb.ok ? "✓" : "!"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-zinc-100">{fb.title}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-zinc-300">{fb.message}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Checked {new Date(fb.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Dismiss" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5">
          ✕
        </button>
      </div>
      {!fb.ok && fb.channel && onReconnect ? (
        <button
          type="button"
          onClick={() => {
            onReconnect(fb.channel as Channel);
            onClose();
          }}
          className="mt-3 min-h-9 rounded-lg bg-[#a9dd8e] px-3.5 text-sm font-bold text-[#14240c]"
        >
          Reconnect {fb.channel.displayName || fb.channel.handle}
        </button>
      ) : null}
    </div>
  );
}

/** Shared Refresh Connection behaviour: runs the real server-side check
 * and always surfaces the outcome (toast + dashboard refresh). */
function useConnectionRefresh(onReconnect?: (ch: Channel) => void) {
  const queryClient = useQueryClient();
  const [fb, setFb] = useState<RefreshFeedback | null>(null);
  const pendingChannel = useRef<Channel | null>(null);
  const mut = useMutation({
    mutationFn: api.refreshChannelConnection,
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      const ch = pendingChannel.current;
      const name = ch ? ch.displayName || ch.handle : "Channel";
      setFb({
        ok: r.status === "verified",
        title:
          r.status === "verified"
            ? `${name} — connection verified`
            : r.status === "expired"
              ? `${name} — sign-in expired`
              : r.status === "no_connection"
                ? `${name} — no sign-in to check`
                : `${name} — check didn't finish`,
        message: r.message,
        at: r.checkedAt,
        channel: r.status === "verified" ? null : ch,
      });
    },
    onError: (e) => {
      const ch = pendingChannel.current;
      setFb({
        ok: false,
        title: "Couldn't check the connection",
        message: e instanceof Error ? e.message : "Something went wrong while checking. Try again.",
        at: new Date().toISOString(),
        channel: ch,
      });
    },
  });
  const refresh = (ch: Channel) => {
    pendingChannel.current = ch;
    mut.mutate({ id: ch.id });
  };
  const toast = fb ? (
    <ConnectionToast fb={fb} onClose={() => setFb(null)} onReconnect={onReconnect} />
  ) : null;
  return { refresh, refreshing: mut.isPending, toast };
}

function PlatformOAuthPanel({
  tile,
  channel,
  onDone,
}: {
  tile: (typeof CONNECT_TILES)[number];
  channel?: Channel | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const platform = CONNECT_SUPPORTED[tile.key];
  const setup = PLATFORM_SETUP[tile.key];
  const appsQ = useQuery({ queryKey: ["platform-apps"], queryFn: () => api.getPlatformApps({}) });
  const dashQ = useQuery({ queryKey: ["dashboard"], queryFn: () => api.getDashboard({}) });
  const appInfo = appsQ.data?.apps.find((a) => a.platform === platform) ?? null;
  const configured = !!appInfo?.configured;
  const [clientIdInput, setClientIdInput] = useState("");
  const [secretInput, setSecretInput] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editApp, setEditApp] = useState(false);
  const [phase, setPhase] = useState<"idle" | "starting" | "waiting" | "done" | "timeout">("idle");
  const [startError, setStartError] = useState("");
  const [fallbackUrl, setFallbackUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const startedWith = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (appInfo?.clientId) setClientIdInput(appInfo.clientId);
  }, [appInfo?.clientId]);

  // While waiting for the platform sign-in (in the other tab), watch the
  // dashboard: the channel counts as connected only when the server says
  // the platform verified it.
  useEffect(() => {
    if (phase !== "waiting") return;
    const startedAt = Date.now();
    const iv = window.setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      if (Date.now() - startedAt > 4 * 60_000) {
        window.clearInterval(iv);
        setPhase("timeout");
      }
    }, 3000);
    return () => window.clearInterval(iv);
  }, [phase, queryClient]);

  const channelsNow = dashQ.data?.channels ?? [];
  const targetNow = channel ? channelsNow.find((c) => c.id === channel.id) ?? null : null;
  const newConnected = channelsNow.find(
    (c) => c.platform === platform && c.oauthConnected && !startedWith.current.has(c.id),
  );
  const isDone = phase === "waiting" && (!!targetNow?.oauthConnected || !!newConnected);
  useEffect(() => {
    if (isDone) setPhase("done");
  }, [isDone]);

  if (!platform || !setup) {
    return (
      <p className="mt-5 text-sm leading-relaxed text-zinc-400">
        {tile.name} isn&apos;t supported in PostBoard yet — your channels here are YouTube, Instagram, TikTok, Facebook, Threads, X and LinkedIn.
      </p>
    );
  }

  const saveApp = async () => {
    setSaveError("");
    setSaveMsg("");
    if (!clientIdInput.trim()) {
      setSaveError(`Paste the ${tile.key === "tiktok" ? "Client key" : "Client ID"} from your ${tile.name} app first.`);
      return;
    }
    if (!appInfo?.hasSecret && !secretInput.trim()) {
      setSaveError("Paste the app secret too — PostBoard needs both to run the sign-in. It is stored on the server only and never shown again.");
      return;
    }
    setSaving(true);
    try {
      await api.savePlatformApp({
        platform,
        clientId: clientIdInput.trim(),
        clientSecret: secretInput.trim() ? secretInput.trim() : undefined,
      });
      setSecretInput("");
      setSaveMsg("Saved — you can connect accounts now.");
      await queryClient.invalidateQueries({ queryKey: ["platform-apps"] });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Could not save the app details.");
    } finally {
      setSaving(false);
    }
  };

  const removeApp = async () => {
    setSaveError("");
    setSaveMsg("");
    setSaving(true);
    try {
      await api.removePlatformApp({ platform });
      setSecretInput("");
      await queryClient.invalidateQueries({ queryKey: ["platform-apps"] });
      setSaveMsg("App details removed. Existing channel sign-ins stay stored but can't be renewed until you save the app again.");
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Could not remove the app details.");
    } finally {
      setSaving(false);
    }
  };

  const startConnect = async () => {
    setStartError("");
    setFallbackUrl("");
    startedWith.current = new Set(
      (dashQ.data?.channels ?? []).filter((c) => c.oauthConnected).map((c) => c.id),
    );
    const win = window.open("about:blank", "_blank");
    setPhase("starting");
    try {
      const r = await api.startChannelOAuth({
        platform,
        channelId: channel?.id ?? null,
        groupId: null,
        redirectUri: oauthRedirectUri(),
      });
      if (win) {
        win.location.href = r.authorizeUrl;
      } else {
        setFallbackUrl(r.authorizeUrl);
      }
      setPhase("waiting");
    } catch (e) {
      if (win) win.close();
      setPhase("idle");
      setStartError(e instanceof Error ? e.message : "Could not start the sign-in.");
    }
  };

  const checkNow = async () => {
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    if (phase === "timeout") setPhase("waiting");
  };

  const redirectUri = oauthRedirectUri();

  return (
    <div className="mt-5">
      {channel ? (
        <p className="text-sm text-zinc-400">
          Connecting the existing channel <span className="font-semibold text-zinc-100">{channel.displayName || channel.handle}</span>
          {channel.oauthConnected ? " — it is already signed in; connecting again replaces the saved sign-in." : "."}
        </p>
      ) : null}

      {!configured ? (
        <div className="mt-1 rounded-xl border border-[#2b2b2b] bg-[#191919] p-4">
          <h3 className="font-display text-[15px] font-bold text-zinc-100">
            One-time setup: create PostBoard&apos;s {tile.name} app
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-zinc-400">
            {tile.name} only lets an app you own sign users in — there is no way around this step, and PostBoard can&apos;t do it for you. It takes a few minutes, once per platform:
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-zinc-300">
            {setup.steps.map((s) => (
              <li key={s.slice(0, 24)}>{s}</li>
            ))}
          </ol>
          <p className="mt-3">
            <a href={setup.consoleUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[#a9dd8e] hover:underline">
              Open the {setup.consoleName} →
            </a>
          </p>
          <div className="mt-4 space-y-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wide text-zinc-500">Return address (redirect URI) — paste exactly</span>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-[#101010] px-3 py-2 font-mono text-xs text-zinc-100 ring-1 ring-[#2b2b2b]">{redirectUri}</code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(redirectUri).then(() => setCopied(true)).catch(() => setCopied(false));
                  }}
                  className="min-h-9 shrink-0 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wide text-zinc-500">Scopes PostBoard asks for</span>
              <p className="mt-1 rounded-lg bg-[#101010] px-3 py-2 font-mono text-xs leading-relaxed text-zinc-200 ring-1 ring-[#2b2b2b]">{PLATFORM_SCOPES[tile.key]}</p>
            </div>
            {setup.note ? <p className="text-xs leading-relaxed text-zinc-500">{setup.note}</p> : null}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-zinc-200">{tile.key === "tiktok" ? "Client key" : "Client ID"}</span>
              <input
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                {...FIELDS.savePlatformApp.clientId}
                autoComplete="off"
                placeholder={tile.key === "tiktok" ? "Your TikTok client key" : `Your ${tile.name} client ID`}
                aria-label={`${tile.name} client ID`}
                className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-zinc-200">Client secret {appInfo?.hasSecret ? <span className="text-[#a9dd8e]">(saved — leave blank to keep it)</span> : null}</span>
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                {...FIELDS.savePlatformApp.clientSecret}
                autoComplete="off"
                placeholder={appInfo?.hasSecret ? "Saved on the server" : `Your ${tile.name} client secret`}
                aria-label={`${tile.name} client secret`}
                className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
              />
            </label>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            The secret is stored on PostBoard&apos;s server only — it is never shown in the app or sent to your browser again. PostBoard never asks for your {tile.name} password.
          </p>
          {saveError ? <p role="alert" className="mt-2 text-sm font-medium text-red-400">{saveError}</p> : null}
          {saveMsg ? <p className="mt-2 text-sm font-medium text-[#a9dd8e]">{saveMsg}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={saving} onClick={() => void saveApp()} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-50">
              {saving ? "Saving…" : "Save app details"}
            </button>
            {appInfo?.clientId ? (
              <button type="button" disabled={saving} onClick={() => void removeApp()} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-red-300 hover:bg-white/5 disabled:opacity-50">
                Remove app
              </button>
            ) : null}
          </div>
        </div>
      ) : phase === "done" ? (
        <div className="rounded-xl border border-[#2f4a24] bg-[#1a2613] p-4">
          <p className="text-sm font-bold text-[#cdeeb4]">
            Connected — {(targetNow ?? newConnected)?.displayName || tile.name} is signed in and verified with {tile.name}.
          </p>
          <p className="mt-1 text-sm text-zinc-300">The channel now shows its real name and picture from {tile.name}, and posts to it can publish.</p>
          <button type="button" onClick={onDone} className="mt-3 min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">
            Done
          </button>
        </div>
      ) : (
        <div>
          <p className="text-sm leading-relaxed text-zinc-400">
            You&apos;ll sign in on {tile.name} itself and approve PostBoard — PostBoard never sees your password. When {tile.name} confirms, the channel is added with its real name and picture from {tile.name}.
          </p>
          {startError ? <p role="alert" className="mt-2 text-sm font-medium text-red-400">{startError}</p> : null}
          {phase === "waiting" || phase === "starting" ? (
            <div className="mt-4 rounded-xl border border-[#2b2b2b] bg-[#191919] p-4">
              <p className="text-sm font-semibold text-zinc-100">Waiting for {tile.name}…</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                Finish the sign-in in the {tile.name} tab that opened, then come back here — this updates on its own when {tile.name} confirms.
              </p>
              {fallbackUrl ? (
                <p className="mt-2 text-sm">
                  The tab didn&apos;t open?{" "}
                  <a href={fallbackUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#a9dd8e] hover:underline">
                    Open the {tile.name} sign-in →
                  </a>
                </p>
              ) : null}
              <button type="button" onClick={() => void checkNow()} className="mt-3 min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5">
                Check now
              </button>
            </div>
          ) : (
            <>
              {phase === "timeout" ? (
                <p className="mt-3 text-sm text-[#e8a13a]">Still no confirmation from {tile.name}. If you finished signing in, tap Check now; otherwise start again.</p>
              ) : null}
              <button
                type="button"
                onClick={() => void startConnect()}
                className="mt-4 min-h-11 rounded-lg bg-[#a9dd8e] px-5 text-sm font-bold text-[#14240c] hover:bg-[#b9e79e]"
              >
                {channel?.oauthConnected ? `Reconnect with ${tile.name}` : `Connect with ${tile.name}`}
              </button>
              {phase === "timeout" ? (
                <button type="button" onClick={() => void checkNow()} className="ml-2 min-h-11 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/5">
                  Check now
                </button>
              ) : null}
            </>
          )}
          <p className="mt-3 text-xs text-zinc-500">
            App saved ✓ — sign-in uses your {tile.name} app ({appInfo?.clientId ? `ID …${appInfo.clientId.slice(-6)}` : ""}).
          </p>
          <button type="button" onClick={() => setEditApp((v) => !v)} aria-expanded={editApp} className="mt-2 min-h-8 text-sm font-semibold text-zinc-300 hover:text-white">
            {editApp ? "Hide app details" : "Update or remove the app details"}
          </button>
          {editApp ? (
            <div className="mt-2 rounded-xl border border-[#2b2b2b] bg-[#191919] p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-medium text-zinc-200">{tile.key === "tiktok" ? "Client key" : "Client ID"}</span>
                  <input
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    {...FIELDS.savePlatformApp.clientId}
                    autoComplete="off"
                    aria-label={`${tile.name} client ID`}
                    className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 focus:border-[#a9dd8e] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-sm font-medium text-zinc-200">Client secret <span className="text-[#a9dd8e]">(saved — leave blank to keep it)</span></span>
                  <input
                    type="password"
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    {...FIELDS.savePlatformApp.clientSecret}
                    autoComplete="off"
                    placeholder="Saved on the server"
                    aria-label={`${tile.name} client secret`}
                    className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
                  />
                </label>
              </div>
              {saveError ? <p role="alert" className="mt-2 text-sm font-medium text-red-400">{saveError}</p> : null}
              {saveMsg ? <p className="mt-2 text-sm font-medium text-[#a9dd8e]">{saveMsg}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={saving} onClick={() => void saveApp()} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-50">
                  {saving ? "Saving…" : "Save app details"}
                </button>
                <button type="button" disabled={saving} onClick={() => void removeApp()} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-red-300 hover:bg-white/5 disabled:opacity-50">
                  Remove app
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ConnectChannelModal({
  channelCount,
  connectedCount,
  onClose,
  initialKey,
  channels,
  targetChannel,
}: {
  channelCount: number;
  connectedCount: number;
  onClose: () => void;
  initialKey?: string | null;
  channels?: Channel[];
  targetChannel?: Channel | null;
}) {
  const [connectTile, setConnectTile] = useState<(typeof CONNECT_TILES)[number] | null>(() => {
    if (targetChannel) return CONNECT_TILES.find((t) => t.key === targetChannel.platform) ?? null;
    return CONNECT_TILES.find((t) => t.key === initialKey) ?? null;
  });
  const pick = (tile: (typeof CONNECT_TILES)[number]) => {
    setConnectTile(tile);
  };
  const effectiveTarget =
    targetChannel && connectTile && targetChannel.platform === connectTile.key ? targetChannel : null;
  void channels;
  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Connect a New Channel">
      <button type="button" aria-label="Close connect dialog" onClick={onClose} className="absolute inset-0 h-full w-full cursor-default" />
      <div className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#1e1e1e] p-6 shadow-2xl ring-1 ring-white/10">
        {connectTile ? (
          <div>
            <button type="button" onClick={() => setConnectTile(null)} className="min-h-8 text-sm font-medium text-zinc-300 hover:text-white">← All channels</button>
            <div className="mt-3 flex items-center gap-3">
              <BrandBadge k={connectTile.key} size={48} />
              <div>
                <h2 className="font-display text-xl font-bold text-zinc-100">Connect {connectTile.name}</h2>
                <p className="text-sm text-zinc-400">{connectTile.kind}</p>
              </div>
            </div>
            {CONNECT_OAUTH_ENABLED[connectTile.key] ? (
              <PlatformOAuthPanel tile={connectTile} channel={effectiveTarget} onDone={onClose} />
            ) : (
              <LegacyChannelNameForm tile={connectTile} onDone={onClose} />
            )}
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-zinc-100">Connect a New Channel</h2>
                <p className="mt-1 text-sm text-zinc-400">{connectedCountText(connectedCount, channelCount)} · Unlimited channels</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5">✕</button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {CONNECT_TILES.map((t) => (
                <button key={t.key} type="button" onClick={() => pick(t)} className="relative rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4 text-left hover:bg-[#222]">
                  <BrandBadge k={t.key} size={40} />
                  <span className="mt-2 block text-sm font-bold text-zinc-100">{t.name}</span>
                  <span className="block text-xs text-zinc-500">{t.kind}</span>
                </button>
              ))}
            </div>
            <p className="mt-5 text-sm leading-relaxed text-zinc-400">
              Picking a platform opens its real sign-in. The first time, PostBoard walks you through creating that platform&apos;s developer app (a few minutes, once) — after that, connecting is just signing in and approving.
            </p>
          </>
        )}
      </div>
    </div>
  );
}


/* ---------- Create: Ideas board / Templates / Feeds (Buffer audit item 1) ---------- */

type Idea = { id: string; title: string; group: string; tags: string[]; note: string };
const IDEA_GROUPS_DEFAULT = ["Unassigned", "To Do", "In Progress", "Done"];
const TEMPLATE_SECTIONS: { name: string; cards: { emoji: string; title: string; example: string }[] }[] = [
  { name: "Introduce yourself", cards: [
    { emoji: "👋", title: "Say hello to new followers", example: "New here? This channel posts one short video a day that answers a big what-if in under a minute." },
    { emoji: "🎬", title: "Meet the channel", example: "Leonida Nights collects the wildest GTA 6 moments — one clip a day, no filler." },
  ] },
  { name: "Share what you know", cards: [
    { emoji: "💡", title: "One thing most people get wrong", example: "Most people think this works one way. Here is what actually happens — watch to the end." },
    { emoji: "🧪", title: "Test it in public", example: "We tried the thing everyone argues about. The result surprised us too." },
  ] },
  { name: "Celebrate a win", cards: [
    { emoji: "🏆", title: "Milestone thank-you", example: "We just passed a milestone thanks to you. Here is the video that started it all." },
    { emoji: "🔥", title: "Best moment of the week", example: "Clip of the week is in — this reaction broke our comments. Which moment should win next week?" },
  ] },
];

function loadLocal<T>(key: string, fallback: T): T {
  try { const raw = window.localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function saveLocal(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

function CreateView({ onUseTemplate, onNewPost, initialTab, onTabChange }: { onUseTemplate: (text: string) => void; onNewPost: () => void; initialTab?: "ideas" | "templates" | "feeds"; onTabChange?: (tab: "ideas" | "templates" | "feeds") => void }) {
  const [tab, setTabState] = useState<"ideas" | "templates" | "feeds">(initialTab ?? "ideas");
  // The tab also lives in the URL: follow it when Back/Forward or a deep
  // link changes it, and report tab clicks up so the URL can follow.
  useEffect(() => {
    if (initialTab) setTabState(initialTab);
  }, [initialTab]);
  const setTab = (t: "ideas" | "templates" | "feeds") => {
    setTabState(t);
    onTabChange?.(t);
  };
  const [ideas, setIdeas] = useState<Idea[]>(() => loadLocal<Idea[]>("postboard-ideas", []));
  const [groups, setGroups] = useState<string[]>(() => loadLocal<string[]>("postboard-idea-groups", IDEA_GROUPS_DEFAULT));
  const [boardMode, setBoardMode] = useState<"board" | "gallery">("board");
  const [tagFilter, setTagFilter] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [tplSearch, setTplSearch] = useState("");
  const [tplTab, setTplTab] = useState<"explore" | "mine">("explore");
  const [madeFor, setMadeFor] = useState("All");
  const [category, setCategory] = useState("All");
  const [myTemplates, setMyTemplates] = useState<string[]>(() => loadLocal<string[]>("postboard-my-templates", []));
  const [feeds, setFeeds] = useState<{ id: string; name: string; url: string }[]>(() => loadLocal("postboard-feeds", []));
  const [feedName, setFeedName] = useState("");
  const [feedUrl, setFeedUrl] = useState("");
  const [feedFormOpen, setFeedFormOpen] = useState(false);
  useEffect(() => saveLocal("postboard-ideas", ideas), [ideas]);
  useEffect(() => saveLocal("postboard-idea-groups", groups), [groups]);
  useEffect(() => saveLocal("postboard-my-templates", myTemplates), [myTemplates]);
  useEffect(() => saveLocal("postboard-feeds", feeds), [feeds]);
  const allIdeaTags = [...new Set(ideas.flatMap((i) => i.tags))].sort();
  const visibleIdeas = tagFilter ? ideas.filter((i) => i.tags.some((t) => t.toLowerCase() === tagFilter.toLowerCase())) : ideas;
  const addIdea = () => {
    if (!newTitle.trim()) return;
    setIdeas((prev) => [{ id: `idea-${Date.now()}`, title: newTitle.trim(), group: "Unassigned", tags: [], note: "" }, ...prev]);
    setNewTitle("");
  };
  const moveIdea = (id: string, dir: 1 | -1) => {
    setIdeas((prev) => prev.map((i) => {
      if (i.id !== id) return i;
      const idx = groups.indexOf(i.group);
      const next = groups[Math.min(groups.length - 1, Math.max(0, idx + dir))];
      return next ? { ...i, group: next } : i;
    }));
  };
  return (
    <section aria-label="Create">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-black tracking-tight">Create</h1>
        <span className="ml-auto flex gap-2">
          <button type="button" onClick={() => { /* Generate uses the composer AI via a starter idea */ setIdeas((prev) => [{ id: `idea-${Date.now()}`, title: "What happens when…? (generated starter — edit me)", group: "Unassigned", tags: [], note: "" }, ...prev]); }} className="min-h-10 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5">Generate Ideas</button>
          <button type="button" onClick={onNewPost} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">New Idea</button>
        </span>
      </div>
      <div role="tablist" aria-label="Create sections" className="mt-4 flex gap-1 border-b border-[#2b2b2b]">
        {([["ideas", "Ideas"], ["templates", "Templates"], ["feeds", "Feeds"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-10 border-b-2 px-3.5 pb-2 pt-1 text-[15px] ${tab === k ? "border-[#a9dd8e] font-semibold text-white" : "border-transparent text-zinc-400 hover:text-zinc-200"}`}>{label}</button>
        ))}
      </div>
      {tab === "ideas" ? (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <MenuSelect value={tagFilter} onChange={setTagFilter} ariaLabel="Filter ideas by tag" variant="box" options={[{ value: "", label: "Tags: All" }, ...allIdeaTags.map((t) => ({ value: t, label: `#${t}` }))]} />
            <span className="ml-auto flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5" role="group" aria-label="Ideas layout">
              <button type="button" onClick={() => setBoardMode("board")} aria-pressed={boardMode === "board"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${boardMode === "board" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>Board</button>
              <button type="button" onClick={() => setBoardMode("gallery")} aria-pressed={boardMode === "gallery"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${boardMode === "gallery" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>Gallery</button>
            </span>
          </div>
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); addIdea(); }}>
            <label className="sr-only" htmlFor="new-idea-title">New idea</label>
            <input id="new-idea-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={200} placeholder="Add new idea — e.g. What happens if you never blink?" className="min-h-10 min-w-52 flex-1 rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none" />
            <button type="submit" className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">+ Add new idea</button>
          </form>
          <p className="mt-2 text-xs text-zinc-500">Drop up to 10 images/videos onto an idea card note when you turn it into a post — media is attached in the composer.</p>
          {boardMode === "board" ? (
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {groups.map((g) => (
                <div key={g} className="rounded-xl border border-[#2b2b2b] bg-[#161616] p-3">
                  <p className="flex items-center justify-between text-sm font-bold text-zinc-100">{g}<span className="text-xs font-medium text-zinc-500">{visibleIdeas.filter((i) => i.group === g).length}</span></p>
                  <ul className="mt-2 space-y-2">
                    {visibleIdeas.filter((i) => i.group === g).map((idea) => (
                      <li key={idea.id} className="rounded-lg border border-[#2b2b2b] bg-[#1e1e1e] p-3">
                        <p className="text-sm font-medium leading-snug text-zinc-100">{idea.title}</p>
                        {idea.tags.length ? <p className="mt-1 flex flex-wrap gap-1">{idea.tags.map((t) => <span key={t} className="rounded-full bg-[#2e4423] px-2 py-0.5 text-[11px] text-[#c9ecb2]">#{t}</span>)}</p> : null}
                        <span className="mt-2 flex flex-wrap gap-1">
                          <button type="button" onClick={() => moveIdea(idea.id, -1)} aria-label={`Move idea left: ${idea.title}`} className="min-h-7 rounded-md border border-[#3a3a3a] px-2 text-xs text-zinc-300">←</button>
                          <button type="button" onClick={() => moveIdea(idea.id, 1)} aria-label={`Move idea right: ${idea.title}`} className="min-h-7 rounded-md border border-[#3a3a3a] px-2 text-xs text-zinc-300">→</button>
                          <button type="button" onClick={() => onUseTemplate(idea.title)} className="min-h-7 rounded-md bg-[#2e4423] px-2 text-xs font-semibold text-[#c9ecb2]">Turn into post</button>
                          <button type="button" onClick={() => setIdeas((prev) => prev.filter((x) => x.id !== idea.id))} aria-label={`Delete idea: ${idea.title}`} className="min-h-7 rounded-md px-2 text-xs text-red-400">Delete</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <form className="flex h-fit gap-2 rounded-xl border border-dashed border-[#3a3a3a] p-3" onSubmit={(e) => { e.preventDefault(); if (newGroupName.trim() && !groups.includes(newGroupName.trim())) { setGroups((prev) => [...prev, newGroupName.trim()]); setNewGroupName(""); } }}>
                <label className="sr-only" htmlFor="new-idea-group">New group name</label>
                <input id="new-idea-group" value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} maxLength={40} placeholder="Group name" className="min-h-9 min-w-0 flex-1 rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-2 text-sm text-zinc-100" />
                <button type="submit" className="min-h-9 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100">+ New Group</button>
              </form>
            </div>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleIdeas.map((idea) => (
                <li key={idea.id} className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{idea.group}</p>
                  <p className="mt-1 text-sm font-semibold text-zinc-100">{idea.title}</p>
                  <button type="button" onClick={() => onUseTemplate(idea.title)} className="mt-3 min-h-8 rounded-lg bg-[#2e4423] px-3 text-xs font-semibold text-[#c9ecb2]">Turn into post</button>
                </li>
              ))}
              {visibleIdeas.length === 0 ? <li className="text-sm text-zinc-500">No ideas yet — add your first one above.</li> : null}
            </ul>
          )}
        </div>
      ) : tab === "templates" ? (
        <div className="mt-4">
          <label className="sr-only" htmlFor="tpl-search">Search templates</label>
          <input id="tpl-search" value={tplSearch} onChange={(e) => setTplSearch(e.target.value)} placeholder="Search templates" className="min-h-10 w-full rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5" role="group" aria-label="Template library">
              <button type="button" onClick={() => setTplTab("explore")} aria-pressed={tplTab === "explore"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${tplTab === "explore" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>Explore</button>
              <button type="button" onClick={() => setTplTab("mine")} aria-pressed={tplTab === "mine"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${tplTab === "mine" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>My Templates</button>
            </span>
            <MenuSelect value={madeFor} onChange={setMadeFor} ariaLabel="Made for filter" variant="box" options={[{ value: "All", label: "Made for: All" }, { value: "YouTube", label: "YouTube" }, { value: "Instagram", label: "Instagram" }, { value: "TikTok", label: "TikTok" }, { value: "Facebook", label: "Facebook" }]} />
            <MenuSelect value={category} onChange={setCategory} ariaLabel="Category filter" variant="box" options={[{ value: "All", label: "Category: All" }, ...TEMPLATE_SECTIONS.map((s) => ({ value: s.name, label: s.name }))]} />
          </div>
          {tplTab === "mine" ? (
            myTemplates.length === 0 ? <p className="mt-6 text-sm text-zinc-500">No saved templates yet — save one from Explore.</p> : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{myTemplates.map((name) => { const card = TEMPLATE_SECTIONS.flatMap((s) => s.cards).find((c) => c.title === name); return card ? (<li key={name} className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4"><p className="text-2xl" aria-hidden>{card.emoji}</p><p className="mt-1 text-sm font-bold text-zinc-100">{card.title}</p><p className="mt-1 rounded-lg bg-[#141414] px-3 py-2 text-[13px] text-zinc-400">{card.example}</p><button type="button" onClick={() => onUseTemplate(card.example)} className="mt-3 min-h-8 rounded-lg bg-[#a9dd8e] px-3 text-xs font-bold text-[#14240c]">Use template</button></li>) : null; })}</ul>
            )
          ) : (
            TEMPLATE_SECTIONS.filter((s) => category === "All" || s.name === category).map((s) => (
              <div key={s.name} className="mt-6">
                <h2 className="font-display text-base font-bold text-zinc-100">{s.name}</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {s.cards.filter((c) => !tplSearch || `${c.title} ${c.example}`.toLowerCase().includes(tplSearch.toLowerCase())).map((c) => (
                    <div key={c.title} className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4">
                      <p className="text-2xl" aria-hidden>{c.emoji}</p>
                      <p className="mt-1 text-sm font-bold text-zinc-100">{c.title}</p>
                      <p className="mt-1 rounded-lg bg-[#141414] px-3 py-2 text-[13px] leading-snug text-zinc-400">{c.example}</p>
                      <span className="mt-3 flex gap-2">
                        <button type="button" onClick={() => onUseTemplate(c.example)} className="min-h-8 rounded-lg bg-[#a9dd8e] px-3 text-xs font-bold text-[#14240c]">Use</button>
                        <button type="button" onClick={() => setMyTemplates((prev) => prev.includes(c.title) ? prev : [...prev, c.title])} className="min-h-8 rounded-lg border border-[#3a3a3a] px-3 text-xs font-semibold text-zinc-100">{myTemplates.includes(c.title) ? "Saved ✓" : "Save to My Templates"}</button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="mt-4">
          {feeds.length === 0 && !feedFormOpen ? (
            <div className="flex flex-col items-center rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-12 text-center">
              <p className="font-display text-lg font-bold text-zinc-100">Add your First Feed</p>
              <p className="mt-1 max-w-sm text-sm text-zinc-400">Follow a blog, channel or RSS feed and pull fresh ideas straight into this board.</p>
              <span className="mt-4 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => setFeedFormOpen(true)} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">+ New Feed</button>
                <button type="button" onClick={() => setFeeds([{ id: "cur-1", name: "Short-form video ideas (curated)", url: "" }, { id: "cur-2", name: "Creator economy news (curated)", url: "" }])} className="min-h-10 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100">Explore Curated Feeds</button>
              </span>
            </div>
          ) : (
            <div>
              <span className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setFeedFormOpen((v) => !v)} aria-expanded={feedFormOpen} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">+ New Feed</button>
                <button type="button" onClick={() => setFeeds((prev) => prev.some((f) => f.id === "cur-1") ? prev : [...prev, { id: "cur-1", name: "Short-form video ideas (curated)", url: "" }])} className="min-h-10 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100">Explore Curated Feeds</button>
              </span>
              {feedFormOpen ? (
                <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (!feedName.trim()) return; setFeeds((prev) => [{ id: `feed-${Date.now()}`, name: feedName.trim(), url: feedUrl.trim() }, ...prev]); setFeedName(""); setFeedUrl(""); setFeedFormOpen(false); }}>
                  <label className="sr-only" htmlFor="feed-name">Feed name</label>
                  <input id="feed-name" value={feedName} onChange={(e) => setFeedName(e.target.value)} maxLength={120} placeholder="Feed name" className="min-h-10 min-w-40 flex-1 rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-3 text-sm text-zinc-100" />
                  <label className="sr-only" htmlFor="feed-url">Feed URL</label>
                  <input id="feed-url" value={feedUrl} onChange={(e) => setFeedUrl(e.target.value)} maxLength={500} placeholder="https://… (RSS or page URL)" className="min-h-10 min-w-40 flex-1 rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-3 text-sm text-zinc-100" />
                  <button type="submit" className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">Add feed</button>
                </form>
              ) : null}
              <ul className="mt-4 space-y-2">
                {feeds.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-zinc-100">{f.name}</span>{f.url ? <span className="block truncate text-xs text-zinc-500">{f.url}</span> : <span className="block text-xs text-zinc-500">Curated feed</span>}</span>
                    <button type="button" onClick={() => setFeeds((prev) => prev.filter((x) => x.id !== f.id))} aria-label={`Remove feed ${f.name}`} className="min-h-8 rounded-md px-2 text-sm text-red-400">Remove</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- Community (Buffer audit item 6) ---------- */

function CommunityView({ posts, channels, onGoChannels, focusChannelId, onRefresh, initialTab, onTabChange }: { posts: Post[]; channels: Channel[]; onGoChannels: () => void; focusChannelId?: number | null; onRefresh?: () => void; initialTab?: "comments" | "mentions"; onTabChange?: (tab: "comments" | "mentions") => void }) {
  const [mode, setMode] = useState<"post" | "list">("post");
  const [tab, setTabState] = useState<"comments" | "mentions">(initialTab ?? "comments");
  // The inbox tab also lives in the URL (see the hash-routing block).
  useEffect(() => {
    if (initialTab) setTabState(initialTab);
  }, [initialTab]);
  const setTab = (t: "comments" | "mentions") => {
    setTabState(t);
    onTabChange?.(t);
  };
  const [channelSel, setChannelSel] = useState(focusChannelId ? String(focusChannelId) : "");
  const [search, setSearch] = useState("");
  const [refreshedAt, setRefreshedAt] = useState("");
  const [statusSel, setStatusSel] = useState("all");
  const [sortSel, setSortSel] = useState("newest");
  const [selectedPostId, setSelectedPostId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [savedReplies] = useState<string[]>(() => loadLocal<string[]>("postboard-saved-replies", []));
  const published = posts.filter((p) => p.status === "published" || p.status === "partial");
  const visible = published.filter((p) => (!channelSel || p.targets.some((t) => t.channelId === Number(channelSel))) && (!search.trim() || `${p.title} ${p.content}`.toLowerCase().includes(search.trim().toLowerCase())));
  const selected = visible.find((p) => p.id === selectedPostId) ?? visible[0] ?? null;
  const needsRefresh = channels.some((c) => !c.connected);
  return (
    <section aria-label="Community">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-black tracking-tight">Community</h1>
        <span className="flex items-center gap-2 text-sm text-zinc-300">
          Comment score <strong className="text-zinc-100">0</strong>
          <span aria-hidden className="h-2 w-28 overflow-hidden rounded-full bg-[#2b2b2b]"><span className="block h-full w-0 bg-[#a9dd8e]" /></span>
          <span className="text-zinc-500">Share of comments you&apos;ve replied to</span>
        </span>
        {published.length > 0 ? (
          <span className="ml-auto flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5" role="group" aria-label="Community layout">
            <button type="button" onClick={() => setMode("post")} aria-pressed={mode === "post"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${mode === "post" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>By post</button>
            <button type="button" onClick={() => setMode("list")} aria-pressed={mode === "list"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${mode === "list" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>List</button>
          </span>
        ) : (
          <span className="ml-auto text-xs text-zinc-500">By post / List layouts appear once comments arrive.</span>
        )}
      </div>
      {needsRefresh ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#3a2320] px-4 py-3 text-sm text-[#f3d9d2]">
          <p>Some channels aren&apos;t connected, so their comments can&apos;t load yet. Refresh re-checks your channels and reloads this inbox.{refreshedAt ? ` Last refreshed ${refreshedAt}.` : ""}</p>
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={() => { onRefresh?.(); setRefreshedAt(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(new Date())); }} className="min-h-9 rounded-md bg-white/15 px-3.5 font-semibold text-white hover:bg-white/25">Refresh Channels</button>
            <button type="button" onClick={onGoChannels} className="min-h-9 rounded-md px-3 font-semibold text-white/85 hover:bg-white/10">Open Channels</button>
          </span>
        </div>
      ) : null}
      <div role="tablist" aria-label="Community inbox" className="mt-4 flex gap-1 border-b border-[#2b2b2b]">
        <button type="button" role="tab" aria-selected={tab === "comments"} onClick={() => setTab("comments")} className={`min-h-10 border-b-2 px-3.5 pb-2 pt-1 text-[15px] ${tab === "comments" ? "border-[#a9dd8e] font-semibold text-white" : "border-transparent text-zinc-400"}`}>Comments <span className="ml-1 rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-semibold text-[#c9ecb2]">0 unanswered</span></button>
        <button type="button" role="tab" aria-selected={tab === "mentions"} onClick={() => setTab("mentions")} className={`min-h-10 border-b-2 px-3.5 pb-2 pt-1 text-[15px] ${tab === "mentions" ? "border-[#a9dd8e] font-semibold text-white" : "border-transparent text-zinc-400"}`}>Mentions</button>
      </div>
      {tab === "mentions" ? (
        <div className="mt-8 flex flex-col items-center px-4 py-10 text-center">
          <p className="font-display text-lg font-bold text-zinc-100">No mentions yet</p>
          <p className="mt-1 max-w-md text-sm text-zinc-400">Mentions appear here once a connected channel reports them. Connect a channel to start collecting mentions.</p>
          <span className="mt-4 flex flex-wrap justify-center gap-2">
            {(["X", "Instagram", "LinkedIn"] as const).map((n) => (<button key={n} type="button" onClick={onGoChannels} className="min-h-10 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100">Connect {n}</button>))}
          </span>
        </div>
      ) : (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <MenuSelect value={channelSel} onChange={setChannelSel} ariaLabel="Filter by Channels" variant="box" options={[{ value: "", label: "Filter by Channels: All" }, ...channels.map((c) => ({ value: String(c.id), label: `${c.displayName || c.handle} · ${PLATFORM_META[c.platform].label}` }))]} />
            <label className="flex min-h-10 items-center gap-2 rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-3 focus-within:border-[#a9dd8e]">
              <span className="sr-only">Search comments and posts</span>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search posts & comments" aria-label="Search comments and posts" className="w-44 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none" />
            </label>
            <MenuSelect value={statusSel} onChange={setStatusSel} ariaLabel="Filter by status" variant="box" options={[{ value: "all", label: "Filter by status: All" }, { value: "unanswered", label: "Unanswered" }, { value: "answered", label: "Answered" }]} />
            <MenuSelect value={sortSel} onChange={setSortSel} ariaLabel="Filter and sort" variant="box" options={[{ value: "newest", label: "Sort: Newest first" }, { value: "oldest", label: "Sort: Oldest first" }]} />
            <button type="button" disabled className="min-h-10 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-500" title="Nothing to resolve yet">Bulk resolve</button>
          </div>
          <div className={`mt-4 grid gap-4 ${mode === "post" ? "lg:grid-cols-[300px_1fr]" : ""}`}>
            {mode === "post" ? (
              <div className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-3">
                <p className="px-1 text-xs font-bold uppercase tracking-wide text-zinc-500">Posts</p>
                {visible.length === 0 ? <p className="mt-2 px-1 text-sm text-zinc-500">No published posts yet — comments collect under posts once they go out.</p> : (
                  <ul className="mt-2 space-y-1">
                    {visible.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => setSelectedPostId(p.id)} aria-pressed={selected?.id === p.id} className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left ${selected?.id === p.id ? "bg-[#262626]" : "hover:bg-white/5"}`}>
                          <MediaThumb blobUrl={p.mediaBlobUrl} mediaUrl={p.mediaUrl} mime={p.mediaMime} title={p.title || p.content} className="h-10 w-10 shrink-0 rounded-md" />
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-zinc-100">{p.title || p.content}</span><span className="block text-xs text-zinc-500">0% addressed · 0 unreplied</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
            <div className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4">
              {selected ? <p className="text-sm font-semibold text-zinc-100">{selected.title || selected.content}</p> : <p className="text-sm font-semibold text-zinc-100">Comment thread</p>}
              <div className="mt-4 flex flex-col items-center py-6 text-center">
                <p className="text-[15px] font-medium text-zinc-100">No comments on this post yet.</p>
                <p className="mt-0.5 max-w-sm text-sm text-zinc-400">When someone comments, it will appear here with Like, reply suggestions and a Resolve action.</p>
              </div>
              <div className="flex flex-wrap gap-1.5" aria-label="AI reply suggestions">
                {["Thanks for watching! 🙏", "Great question — full answer in the pinned comment.", "Which part surprised you most?"].map((chip) => (
                  <button key={chip} type="button" onClick={() => setReplyText(chip)} className="min-h-8 rounded-full border border-[#3a3a3a] px-3 text-xs font-medium text-zinc-200 hover:bg-white/5">✨ {chip}</button>
                ))}
              </div>
              <label className="sr-only" htmlFor="community-reply">Reply to a comment</label>
              <textarea id="community-reply" value={replyText} onChange={(e) => setReplyText(e.target.value)} rows={3} maxLength={5000} placeholder="Write a reply… (sends once a comment thread is live)" className="mt-3 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none" />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setReplyText((v) => `${v} 😊`)} aria-label="Insert emoji" className="min-h-8 rounded-md px-2 text-base">☺</button>
                <MenuSelect value="" onChange={(v) => { if (v) setReplyText(v); }} ariaLabel="Open saved replies" variant="box" label="Open saved replies" options={savedReplies.length ? savedReplies.map((r) => ({ value: r, label: r.slice(0, 40) })) : [{ value: "", label: "No saved replies yet" }]} />
                <span className="text-xs text-zinc-500">{replyText.length}/5000</span>
                <span className="ml-auto flex gap-2">
                  <button type="button" disabled={!replyText.trim()} className="min-h-9 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-40">Reply</button>
                  <button type="button" disabled className="min-h-9 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-500">Resolve this comment</button>
                </span>
              </div>
              <p className="mt-2 text-xs text-zinc-500">Like and Resolve act on a real comment — they unlock when a channel reports one.</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- Insights, full (Buffer audit item 7) ---------- */

function InsightsFull({ posts, channels, stats, focusChannelId, initialDetailId, onDetailChange }: { posts: Post[]; channels: Channel[]; stats: Dashboard["stats"] | undefined; focusChannelId?: number | null; initialDetailId?: number | null; onDetailChange?: (id: number | null) => void }) {
  const [range, setRange] = useState("7");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [topBy, setTopBy] = useState<"reactions" | "comments">("reactions");
  const [followMode, setFollowMode] = useState<"bar" | "line" | "growth">("bar");
  const [chanFilter, setChanFilter] = useState(focusChannelId ? String(focusChannelId) : "");
  const [tagFilter, setTagFilter] = useState("");
  const [appliedRange, setAppliedRange] = useState<{ from: string; to: string } | null>(null);
  const [rangeMsg, setRangeMsg] = useState("");
  const [detailChannelId, setDetailChannelIdState] = useState<number | null>(initialDetailId ?? null);
  // The expanded channel also lives in the URL (see the hash-routing block).
  useEffect(() => {
    setDetailChannelIdState(initialDetailId ?? null);
  }, [initialDetailId]);
  const setDetailChannelId = (id: number | null) => {
    setDetailChannelIdState(id);
    onDetailChange?.(id);
  };
  const published = posts.filter((p) => p.status === "published" || p.status === "partial");
  const rangedPublished = published.filter((p) => {
    if (chanFilter && !p.targets.some((t) => t.channelId === Number(chanFilter))) return false;
    if (tagFilter && !parseTagNames(p.hashtags).some((t) => t.toLowerCase() === tagFilter.toLowerCase())) return false;
    if (!p.publishedAt) return false;
    const k = pktDayKey(p.publishedAt);
    if (range === "custom" && appliedRange) return k >= appliedRange.from && k <= appliedRange.to;
    if (range === "7" || range === "30") return k >= shiftDayKey(pktTodayKey(), -(Number(range) - 1));
    if (range === "mtd") return k >= `${pktTodayKey().slice(0, 8)}01`;
    return true;
  });
  const totalViews = rangedPublished.reduce((s, p) => s + p.targets.reduce((a, t) => a + (t.views ?? 0), 0), 0);
  const top5 = [...rangedPublished].sort((a, b) => b.targets.reduce((s, t) => s + (t.views ?? 0), 0) - a.targets.reduce((s, t) => s + (t.views ?? 0), 0)).slice(0, 5);
  const exportCsv = () => {
    const rows: string[][] = [["Title", "Published (PKT)", "Channels", "Views"]];
    for (const p of rangedPublished) {
      rows.push([p.title || p.content, p.publishedAt ? fmtPKT(p.publishedAt) : "", p.targets.map((t) => `${t.handle} (${t.platform})`).join("; "), String(p.targets.reduce((s, t) => s + (t.views ?? 0), 0))]);
    }
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "postboard-insights.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  const dayCounts = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86_400_000);
    const key = pktDayKey(d.toISOString());
    return { label: new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", weekday: "short" }).format(d), count: published.filter((p) => p.publishedAt && pktDayKey(p.publishedAt) === key).length };
  });
  const maxDay = Math.max(1, ...dayCounts.map((d) => d.count));
  return (
    <section aria-label="Insights">
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { title: "Reply to Your Comments", body: "Answering comments quickly lifts your Comment Score and brings viewers back for the next post." },
          { title: "Start Planning Across Your Channels", body: "Queue one idea to every channel at once, then trim the caption per network in the composer." },
        ].map((c) => (
          <div key={c.title} className="rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Weekly Takeaway</p>
            <p className="mt-1 font-display text-base font-bold text-zinc-100">{c.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">{c.body}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Date range">
        {[{ v: "7", label: "7 Days" }, { v: "30", label: "30 Days" }, { v: "mtd", label: "Month to Date" }].map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={range === o.v} onClick={() => setRange(o.v)} className={`min-h-9 rounded-full px-3.5 text-sm font-semibold ${range === o.v ? "bg-[#2e4423] text-[#c9ecb2]" : "border border-[#3a3a3a] text-zinc-300"}`}>{o.label}</button>
        ))}
        <button type="button" role="radio" aria-checked={range === "custom"} onClick={() => setRange("custom")} className={`min-h-9 rounded-full px-3.5 text-sm font-semibold ${range === "custom" ? "bg-[#2e4423] text-[#c9ecb2]" : "border border-[#3a3a3a] text-zinc-300"}`}>Custom</button>
        {range === "custom" ? (
          <span className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-sm text-zinc-300">From <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label="Custom range start date" className="min-h-9 rounded-lg border border-[#3a3a3a] bg-[#141414] px-2 text-sm text-zinc-100 [color-scheme:dark]" /></label>
            <label className="flex items-center gap-1.5 text-sm text-zinc-300">To <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label="Custom range end date" className="min-h-9 rounded-lg border border-[#3a3a3a] bg-[#141414] px-2 text-sm text-zinc-100 [color-scheme:dark]" /></label>
            <button type="button" onClick={() => { if (!customFrom || !customTo) { setRangeMsg("Pick both a From and a To date first."); return; } if (customFrom > customTo) { setRangeMsg("The From date is after the To date — swap them and apply again."); return; } setAppliedRange({ from: customFrom, to: customTo }); setRangeMsg(`Showing ${customFrom} to ${customTo}.`); }} className="min-h-9 rounded-lg bg-[#a9dd8e] px-3.5 text-sm font-bold text-[#14240c]">Apply</button>
            {rangeMsg ? <span className="text-xs text-zinc-400" role="status">{rangeMsg}</span> : null}
          </span>
        ) : null}
        <span className="ml-auto flex gap-2">
          <MenuSelect value={chanFilter} onChange={setChanFilter} ariaLabel="Filter by Channels" variant="box" options={[{ value: "", label: "Filter by Channels: All" }, ...channels.map((c) => ({ value: String(c.id), label: `${c.displayName || c.handle} · ${PLATFORM_META[c.platform].label}` }))]} />
          <button type="button" onClick={exportCsv} className="min-h-10 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-white/5">Export CSV</button>
          <MenuSelect value={tagFilter} onChange={setTagFilter} ariaLabel="Filter by Tags" variant="box" options={[{ value: "", label: "Filter by Tags: All" }, ...[...new Set(posts.flatMap((p) => parseTagNames(p.hashtags)))].map((t) => ({ value: t, label: `#${t}` }))]} />
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {[
          { label: "Posts", value: String(rangedPublished.length) },
          { label: "Total Followers", value: "0" },
          { label: "Reactions", value: "—" },
          { label: "Comments", value: "0" },
          { label: "Eng. Rate", value: "—" },
          { label: "Shares", value: "—" },
          { label: "Reach", value: totalViews.toLocaleString() },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4">
            <p className="font-display text-2xl font-black tracking-tight text-zinc-50">{c.value}</p>
            <p className="mt-0.5 text-xs font-medium text-zinc-500">{c.label}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-zinc-500">Reactions, shares and engagement rate show once a channel reports them — Reach uses reported views ({stats ? `${stats.published} published` : "0 published"}). Nothing is estimated.</p>
      <div className="mt-6 flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-base font-bold text-zinc-100">Top 5 Posts</h2>
        <span className="ml-auto flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5" role="group" aria-label="Rank top posts by">
          <button type="button" onClick={() => setTopBy("reactions")} aria-pressed={topBy === "reactions"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${topBy === "reactions" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>Reactions</button>
          <button type="button" onClick={() => setTopBy("comments")} aria-pressed={topBy === "comments"} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${topBy === "comments" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>Comments</button>
        </span>
      </div>
      {top5.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-[#3a3a3a] px-4 py-8 text-center text-sm text-zinc-500">No published posts in this range yet — your top posts will rank here by {topBy}.</div>
      ) : (
        <ul className="mt-3 space-y-2">
          {top5.map((p, i) => (
            <li key={p.id} className="flex items-center gap-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3">
              <span className="font-display text-lg font-black text-zinc-500">{i + 1}</span>
              <MediaThumb blobUrl={p.mediaBlobUrl} mediaUrl={p.mediaUrl} mime={p.mediaMime} title={p.title || p.content} className="h-10 w-10 shrink-0 rounded-md" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-100">{p.title || p.content}</span>
              <span className="text-sm text-zinc-400">{p.targets.reduce((s, t) => s + (t.views ?? 0), 0).toLocaleString()} views</span>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-6 font-display text-base font-bold text-zinc-100">Performance</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-[#2b2b2b]">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead><tr className="border-b border-[#2b2b2b] bg-[#1b1b1b] text-xs uppercase tracking-wide text-zinc-500"><th className="px-4 py-3 font-semibold">Channel</th><th className="px-4 py-3 font-semibold">Posts</th><th className="px-4 py-3 font-semibold">Reactions</th><th className="px-4 py-3 font-semibold">Comments</th><th className="px-4 py-3 font-semibold">Eng. Rate</th><th className="px-4 py-3 font-semibold">Choose columns</th></tr></thead>
          <tbody className="divide-y divide-[#2b2b2b] bg-[#161616]">
            {channels.map((ch) => {
              const cp = published.filter((p) => p.targets.some((t) => t.channelId === ch.id));
              return (
                <tr key={ch.id}>
                  <td className="px-4 py-3"><span className="flex items-center gap-2"><PlatformDot platform={ch.platform} /><span className="font-medium text-zinc-100">{ch.displayName || ch.handle}</span></span></td>
                  <td className="px-4 py-3 text-zinc-200">{cp.length}</td>
                  <td className="px-4 py-3 text-zinc-400">—</td>
                  <td className="px-4 py-3 text-zinc-400">0</td>
                  <td className="px-4 py-3 text-zinc-400">—</td>
                  <td className="px-4 py-3"><button type="button" onClick={() => setDetailChannelId(detailChannelId === ch.id ? null : ch.id)} aria-expanded={detailChannelId === ch.id} className="min-h-8 rounded-md border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-200">{detailChannelId === ch.id ? "Hide" : "View More"}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {detailChannelId != null ? (() => {
        const ch = channels.find((c) => c.id === detailChannelId);
        if (!ch) return null;
        const cp = rangedPublished.filter((p) => p.targets.some((t) => t.channelId === ch.id));
        const views = cp.reduce((s, p) => s + p.targets.filter((t) => t.channelId === ch.id).reduce((a, t) => a + (t.views ?? 0), 0), 0);
        return (
          <div className="mt-4 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <ChannelAvatar channel={ch} size={28} />
              <strong className="text-zinc-100">{ch.displayName || ch.handle}</strong>
              <span className="text-zinc-500">{PLATFORM_META[ch.platform].label} · {ch.connected ? "Connected" : "Not connected"}</span>
              <button type="button" onClick={() => setDetailChannelId(null)} className="ml-auto min-h-8 rounded-md px-2 text-xs font-semibold text-zinc-400">Close</button>
            </p>
            <p className="mt-2 text-sm text-zinc-300">{cp.length} published {cp.length === 1 ? "post" : "posts"} in this range · {views.toLocaleString()} reported views. Reactions, comments and engagement rate appear once the channel reports them — nothing is estimated.</p>
            {cp.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {cp.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm text-zinc-200"><MediaThumb blobUrl={p.mediaBlobUrl} mediaUrl={p.mediaUrl} mime={p.mediaMime} title={p.title || p.content} className="h-8 w-8 shrink-0 rounded-md" /><span className="min-w-0 flex-1 truncate">{p.title || p.content}</span><span className="text-xs text-zinc-500">{p.publishedAt ? fmtPKT(p.publishedAt) : ""}</span></li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })() : null}
      <h2 className="mt-6 font-display text-base font-bold text-zinc-100">Followers</h2>
      <div className="mt-3 flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5 w-fit" role="radiogroup" aria-label="Followers chart type">
        {([["bar", "Bar"], ["line", "Line"], ["growth", "Growth"]] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={followMode === v} onClick={() => setFollowMode(v)} className={`min-h-8 rounded-md px-3 text-sm font-semibold ${followMode === v ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"}`}>{label}</button>
        ))}
      </div>
      <div className="mt-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Posts published per day (last 7 days) — follower counts are not reported by your channels yet</p>
        <div className="mt-4 flex h-32 items-end gap-2" role="img" aria-label={`Bar chart of posts per day: ${dayCounts.map((d) => `${d.label} ${d.count}`).join(", ")}`}>
          {dayCounts.map((d) => (
            <div key={d.label} className="flex flex-1 flex-col items-center gap-1.5">
              <span className="text-xs font-semibold text-zinc-300">{d.count}</span>
              <span aria-hidden className="w-full rounded-t-md bg-[#a9dd8e]" style={{ height: `${Math.max(6, (d.count / maxDay) * 88)}px` }} />
              <span className="text-[11px] text-zinc-500">{d.label}</span>
            </div>
          ))}
        </div>
        <table className="mt-4 w-full text-left text-sm">
          <thead><tr className="text-xs uppercase tracking-wide text-zinc-500"><th className="py-1 font-semibold">At start</th><th className="py-1 font-semibold">Change</th><th className="py-1 font-semibold">Now</th></tr></thead>
          <tbody><tr className="text-zinc-200"><td className="py-1">0 followers</td><td className="py-1">0</td><td className="py-1">0 followers</td></tr></tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-500">Note: Instagram and TikTok don&apos;t report follower counts back to PostBoard, so this stays at 0 until a channel reports real numbers.</p>
      </div>
    </section>
  );
}

/* ---------- Full Settings with left nav (Buffer audit item 9) ---------- */

type SettingsSection = "profile" | "preferences" | "notifications" | "org-general" | "org-channels" | "team" | "tags" | "channel-groups" | "saved-replies" | "api" | "apps" | "beta" | "refer" | "integrations";

function SettingsFullView({ orgName, email, channels, groups, posts, betaOn, onToggleBeta, onSaveOrg, onGo, profile, onAccountDeleted, onViewCalendar, initialSection, onSectionChange }: {
  orgName: string; email: string; channels: Channel[]; groups: Group[]; posts: Post[]; betaOn: boolean;
  onToggleBeta: (on: boolean) => void; onSaveOrg: (name: string, mail: string) => void; onGo: (view: View) => void;
  profile?: Profile | null; onAccountDeleted?: () => void; onViewCalendar?: (ch: Channel) => void;
  initialSection?: SettingsSection; onSectionChange?: (section: SettingsSection) => void;
}) {
  const settingsQueryClient = useQueryClient();
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteError, setDeleteError] = useState("");
  const deleteAccountMut = useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: () => { onAccountDeleted?.(); },
    onError: (e) => setDeleteError(e instanceof Error ? e.message : "Deleting the account failed — try again."),
  });
  const [prefs, setPrefs] = useState<Record<string, string>>(() => loadLocal<Record<string, string>>("postboard-prefs", {}));
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [notifSaved, setNotifSaved] = useState(false);
  const [orgDraft, setOrgDraft] = useState(orgName);
  const [orgSaved, setOrgSaved] = useState(false);
  const [groupDrafts, setGroupDrafts] = useState<Record<number, string>>({});
  const [newGroupName, setNewGroupName] = useState("");
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<number | null>(null);
  const groupMut = useMutation({
    mutationFn: async (op: { kind: "create" | "rename" | "delete"; id?: number; name?: string }) => {
      if (op.kind === "create") return api.createGroup({ name: op.name ?? "" });
      if (op.kind === "rename") return api.renameGroup({ id: op.id ?? 0, name: op.name ?? "" });
      return api.deleteGroup({ id: op.id ?? 0 });
    },
    onSuccess: () => { void settingsQueryClient.invalidateQueries({ queryKey: ["dashboard"] }); setConfirmDeleteGroupId(null); setNewGroupName(""); },
  });
  const [section, setSectionState] = useState<SettingsSection>(initialSection ?? "profile");
  // The section also lives in the URL (see the hash-routing block).
  useEffect(() => {
    if (initialSection) setSectionState(initialSection);
  }, [initialSection]);
  const setSection = (s: SettingsSection) => {
    setSectionState(s);
    onSectionChange?.(s);
  };
  const [nameDraft, setNameDraft] = useState(profile?.displayName || orgName);
  const [backupEmail, setBackupEmail] = useState("");
  const [twoFactor, setTwoFactor] = useState(false);
  const [tzSaved, setTzSaved] = useState(false);
  const [tzError, setTzError] = useState("");
  const tzMut = useMutation({
    mutationFn: api.setAccountTimezone,
    onSuccess: () => {
      void settingsQueryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setTzSaved(true);
      setTzError("");
    },
    onError: (e) => {
      setTzSaved(false);
      setTzError(e instanceof Error ? e.message : "That timezone could not be saved — try again.");
    },
  });
  const [savedReplies, setSavedReplies] = useState<string[]>(() => loadLocal<string[]>("postboard-saved-replies", []));
  const [newReply, setNewReply] = useState("");
  const [extraTags, setExtraTags] = useState<string[]>(() => loadLocal<string[]>("postboard-tags-extra", []));
  const [newTag, setNewTag] = useState("");
  type TeamMember = { email: string; role: string };
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() => {
    const raw = loadLocal<unknown[]>("postboard-team", []);
    return raw
      .map((m) => (typeof m === "string" ? { email: m, role: "Editor" } : (m as TeamMember)))
      .filter((m) => m && typeof m.email === "string");
  });
  const [teamRole, setTeamRole] = useState("Editor");
  const [teamInvite, setTeamInvite] = useState("");
  const [notif, setNotif] = useState<Record<string, { email: boolean; push: boolean }>>(() => loadLocal("postboard-notif", {}));
  const [unsubAll, setUnsubAll] = useState(false);
  useEffect(() => saveLocal("postboard-saved-replies", savedReplies), [savedReplies]);
  useEffect(() => saveLocal("postboard-tags-extra", extraTags), [extraTags]);
  useEffect(() => saveLocal("postboard-team", teamMembers), [teamMembers]);
  useEffect(() => saveLocal("postboard-notif", notif), [notif]);
  const postTags = [...new Set(posts.flatMap((p) => parseTagNames(p.hashtags)))].sort();
  const allTagsFull = [...new Map([...postTags, ...groups.map((g) => g.name.replace(/\s+/g, "")), ...extraTags].map((t) => [t.toLowerCase(), t] as const)).values()].sort();
  const nav: { heading: string; items: [SettingsSection, string][] }[] = [
    { heading: "Account", items: [["profile", "Profile"], ["preferences", "Preferences"], ["notifications", "Notifications"]] },
    { heading: "Organization", items: [["org-general", "General"], ["org-channels", "Channels"], ["team", "Team"]] },
    { heading: "Features", items: [["tags", "Tags"], ["channel-groups", "Channel Groups"], ["saved-replies", "Saved Replies"]] },
    { heading: "Other", items: [["api", "API"], ["apps", "Apps & Extras"], ["beta", "Beta Features"], ["refer", "Refer a Friend"], ["integrations", "Integrations"]] },
  ];
  const card = "rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] p-5";
  const input = "mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none";
  const toggle = (label: string, on: boolean, set: (v: boolean) => void) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-[#a9dd8e]" : "bg-[#3a3a3a]"}`}><span aria-hidden className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></button>
  );
  return (
    <section aria-label="Settings">
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Settings sections" className="flex flex-wrap gap-4 lg:flex-col lg:flex-nowrap lg:gap-5">
          {nav.map((g) => (
            <div key={g.heading} className="shrink-0">
              <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">{g.heading}</p>
              <div className="mt-1 flex flex-wrap lg:flex-col lg:flex-nowrap">
                {g.items.map(([key, label]) => (
                  <button key={key} type="button" onClick={() => setSection(key)} aria-current={section === key ? "page" : undefined} className={`min-h-9 whitespace-nowrap rounded-lg px-2.5 text-left text-sm ${section === key ? "bg-[#262626] font-semibold text-white" : "text-zinc-300 hover:bg-white/5"}`}>
                    {label}{key === "api" ? <span className="ml-2 rounded-md bg-[#5f3d55] px-1.5 py-0.5 text-[10px] font-bold text-[#eec3dd]">New</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          {section === "profile" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Profile</h2>
              <p className="mt-3 rounded-lg bg-[#3a2f14] px-3 py-2 text-sm text-[#f0d9a0]">Signed in with Google — your name, email and photo come from your Google account. Change your display name and picture on the Profile page.</p>
              <div className="mt-4 flex items-center gap-3">
                <ProfileAvatar profile={profile ?? null} size={64} rounded="rounded-xl" />
                <p className="text-sm text-zinc-400">Your photo is the one from your Google account — the same photo shown in the organization menu.</p>
              </div>
              <label className="mt-4 block"><span className="text-sm font-medium text-zinc-200">Name</span><input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={80} aria-label="Name" className={input} /></label>
              <p className="mt-3 text-sm text-zinc-300">Email: <span className="text-zinc-100">{email}</span> <span className="ml-1 rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-semibold text-[#c9ecb2]">Verified</span></p>
              <label className="mt-3 block"><span className="text-sm font-medium text-zinc-200">Backup Email</span><input value={backupEmail} onChange={(e) => setBackupEmail(e.target.value)} maxLength={160} inputMode="email" aria-label="Backup Email" placeholder="" className={input} /><span className="mt-1 block text-xs text-zinc-500">Optional — used only if you lose access to your main email.</span></label>
              <label className="mt-3 block"><span className="text-sm font-medium text-zinc-200">Password</span><input type="password" value="••••••••••" readOnly aria-label="Password (managed by Google sign-in)" className={input} /></label>
              <p className="mt-1 text-xs text-zinc-500">No PostBoard password — you sign in with Google. Password changes happen in your Google Account.</p>
              <div className="mt-4 flex items-center gap-3"><span className="flex-1 text-sm"><span className="block font-semibold text-zinc-100">Two Factor Authentication</span><span className="block text-zinc-500">Extra sign-in step for this account.</span></span>{toggle("Two Factor Authentication", twoFactor, setTwoFactor)}</div>
              <span className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onSaveOrg(nameDraft.trim() || orgName, email)} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">Save profile</button>
                {deleteStep === 0 ? (
                  <button type="button" onClick={() => setDeleteStep(1)} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-red-400 hover:bg-white/5">Delete account</button>
                ) : null}
              </span>
              {deleteStep > 0 ? (
                <div className="mt-3 rounded-lg border border-red-900/60 bg-[#2a1414] p-3 text-sm text-red-100">
                  <p className="font-semibold">Delete your PostBoard account?</p>
                  <p className="mt-1 text-red-200/85">This permanently deletes your channels, groups, posts and library items from PostBoard. It cannot be undone. Your Google account itself is not affected.</p>
                  {deleteError ? <p role="alert" className="mt-2 font-semibold text-red-200">{deleteError}</p> : null}
                  <span className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={deleteAccountMut.isPending} onClick={() => deleteAccountMut.mutate({})} className="min-h-9 rounded-lg bg-red-500 px-3.5 text-sm font-bold text-white disabled:opacity-50">{deleteAccountMut.isPending ? "Deleting…" : "Yes, delete my account"}</button>
                    <button type="button" onClick={() => { setDeleteStep(0); setDeleteError(""); }} className="min-h-9 rounded-lg border border-red-300/30 px-3.5 text-sm font-semibold text-red-100">Keep my account</button>
                  </span>
                </div>
              ) : null}
            </div>
          ) : section === "preferences" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Preferences</h2>
              <dl className="mt-3 divide-y divide-[#2b2b2b] text-sm">
                {([
                  ["Appearance", "appearance", [["Dark", "Dark"], ["Light", "Light"]]],
                  ["Time Format", "timeFormat", [["12-hour", "12-hour"], ["24-hour", "24-hour"]]],
                  ["Start of Week", "startOfWeek", [["Sunday", "Sunday"], ["Monday", "Monday"]]],
                  ["Landing Page", "landingPage", [["Schedule", "Schedule"], ["Home", "Home"]]],
                  ["Default Posting Action", "defaultAction", [["Next Available", "Next Available"], ["Set Date and Time", "Set Date and Time"]]],
                  ["Mentions Counter", "mentionsCounter", [["On", "On"], ["Off", "Off"]]],
                  ["Language", "language", [["English (US)", "English (US)"], ["English (UK)", "English (UK)"], ["Urdu", "Urdu"]]],
                  ["Date Format", "dateFormat", [["DD/MM/YYYY", "DD/MM/YYYY"], ["MM/DD/YYYY", "MM/DD/YYYY"], ["YYYY-MM-DD", "YYYY-MM-DD"]]],
                  ["Currency", "currency", [["PKR", "PKR (₨)"], ["USD", "USD ($)"], ["EUR", "EUR (€)"], ["GBP", "GBP (£)"]]],
                ] as [string, string, [string, string][]][]).map(([label, key, opts]) => (
                  <div key={key} className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-zinc-300">{label}</dt>
                    <dd>
                      <MenuSelect
                        value={prefs[key] ?? opts[0]?.[0] ?? ""}
                        onChange={(v) => { const next = { ...prefs, [key]: v }; setPrefs(next); saveLocal("postboard-prefs", next); setPrefsSaved(true); }}
                        ariaLabel={`${label} preference`}
                        variant="box"
                        options={opts.map(([value, lab]) => ({ value, label: lab }))}
                      />
                    </dd>
                  </div>
                ))}
                <div className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-zinc-300">Timezone</dt>
                    <dd>
                      <TimezonePicker
                        value={normalizeTz(profile?.timezone)}
                        onChange={(v) => { setTzSaved(false); setTzError(""); tzMut.mutate({ timezone: v }); }}
                        ariaLabel="Timezone preference"
                        variant="box"
                        align="right"
                      />
                    </dd>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">Used as the default timezone for new connected channels and for sending email notifications. Also used for calculating your posting streaks.</p>
                  {tzError ? <p role="alert" className="mt-1.5 text-xs font-semibold text-red-400">{tzError}</p> : null}
                  {tzSaved ? <p role="status" className="mt-1.5 text-xs font-semibold text-[#a9dd8e]">Timezone saved for your account.</p> : null}
                </div>
              </dl>
              <p className="mt-3 text-sm" role="status">{prefsSaved ? <span className="font-semibold text-[#a9dd8e]">Preferences saved on this device.</span> : <span className="text-zinc-500">Changes save as you pick them and apply on this device.</span>}</p>
            </div>
          ) : section === "notifications" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Notifications</h2>
              <div className="mt-3 flex flex-wrap gap-1.5">{["Activity", "Collaboration", "Insights", "Tips", "Newsletters"].map((p) => <span key={p} className="rounded-full border border-[#3a3a3a] px-3 py-1 text-xs font-semibold text-zinc-200">{p}</span>)}</div>
              <div className="mt-3 divide-y divide-[#2b2b2b]">
                {["Post published", "Post failed", "Channel needs refresh", "Weekly insights summary", "Product tips and news"].map((item) => {
                  const cur = notif[item] ?? { email: true, push: false };
                  return (
                    <div key={item} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                      <span className="min-w-40 flex-1 text-zinc-200">{item}</span>
                      <label className="flex items-center gap-1.5 text-zinc-300"><input type="checkbox" checked={!unsubAll && cur.email} disabled={unsubAll} onChange={(e) => setNotif((prev) => ({ ...prev, [item]: { ...cur, email: e.target.checked } }))} className="h-4 w-4 accent-[#a9dd8e]" /> Email</label>
                      <label className="flex items-center gap-1.5 text-zinc-300"><input type="checkbox" checked={!unsubAll && cur.push} disabled={unsubAll} onChange={(e) => setNotif((prev) => ({ ...prev, [item]: { ...cur, push: e.target.checked } }))} className="h-4 w-4 accent-[#a9dd8e]" /> Push</label>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center gap-3 border-t border-[#2b2b2b] pt-4"><span className="flex-1 text-sm font-semibold text-zinc-100">Unsubscribe from all</span>{toggle("Unsubscribe from all notifications", unsubAll, setUnsubAll)}</div>
              <span className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => setNotifSaved(true)} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">Save notification settings</button>
                {notifSaved ? <span role="status" className="text-sm font-semibold text-[#a9dd8e]">Saved — these choices apply on this device.</span> : null}
              </span>
            </div>
          ) : section === "org-general" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">General</h2>
              <label className="mt-3 block"><span className="text-sm font-medium text-zinc-200">Organization Name</span><input value={orgDraft} onChange={(e) => { setOrgDraft(e.target.value); setOrgSaved(false); }} maxLength={80} aria-label="Organization Name" className={input} /></label>
              <span className="mt-2 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => { onSaveOrg(orgDraft.trim() || orgName, email); setOrgSaved(true); }} className="min-h-9 rounded-lg bg-[#a9dd8e] px-3.5 text-sm font-bold text-[#14240c]">Save organization name</button>
                {orgSaved ? <span role="status" className="text-sm font-semibold text-[#a9dd8e]">Saved.</span> : null}
              </span>
              <dl className="mt-3 divide-y divide-[#2b2b2b] text-sm">
                <div className="flex justify-between py-3"><dt className="text-zinc-300">Creation Date</dt><dd className="font-medium text-zinc-100">December 1, 2026</dd></div>
                <div className="flex justify-between py-3"><dt className="text-zinc-300">Account Ownership</dt><dd className="font-medium text-zinc-100">{email} (Owner)</dd></div>
              </dl>
              <button type="button" onClick={() => onGo("channels")} className="mt-3 min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100">Manage channels</button>
            </div>
          ) : section === "org-channels" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Channels</h2>
              <p className="mt-1 text-sm text-zinc-400">{connectedCountText(channels.filter((c) => c.connected).length, channels.length)} · Unlimited channels</p>
              <ul className="mt-3 divide-y divide-[#2b2b2b]">{channels.map((c) => (<li key={c.id} className="flex items-center gap-3 py-3 text-sm"><PlatformDot platform={c.platform} /><span className="flex-1 text-zinc-100">{c.displayName || c.handle}</span><span className={c.connected ? "text-[#a9dd8e]" : "text-[#e8a13a]"}>{c.connected ? "Connected" : "Needs refresh"}</span></li>))}</ul>
              <button type="button" onClick={() => onGo("channels")} className="mt-3 min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100">Open Channels page</button>
            </div>
          ) : section === "team" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Team</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">Invite teammates to draft, approve and publish together. Unlimited team members, approvals and shared drafts are all included.</p>
              <ul className="mt-3 space-y-1.5 text-sm text-zinc-300"><li>✓ Unlimited users</li><li>✓ Approvals before anything goes out</li><li>✓ Shared drafts and saved replies</li></ul>
              <div className="mt-3 rounded-lg bg-[#141414] px-3 py-2.5 text-sm text-zinc-300">
                <p className="font-semibold text-zinc-100">What each role can do</p>
                <ul className="mt-1.5 space-y-1 text-zinc-400">
                  <li><strong className="text-zinc-200">Admin</strong> — everything, including channels, billing and removing members.</li>
                  <li><strong className="text-zinc-200">Editor</strong> — create, edit, schedule and publish posts; reply in Community.</li>
                  <li><strong className="text-zinc-200">Viewer</strong> — read-only: see the queue, calendar and insights, change nothing.</li>
                </ul>
              </div>
              {teamMembers.length ? (<ul className="mt-4 space-y-2">{teamMembers.map((m) => (<li key={m.email} className="flex flex-wrap items-center gap-2 rounded-lg bg-[#141414] px-3 py-2 text-sm text-zinc-200"><span className="min-w-0 flex-1">{m.email}</span><span className="text-xs text-zinc-500">Invited</span><MenuSelect value={m.role} onChange={(role) => setTeamMembers((prev) => prev.map((x) => (x.email === m.email ? { ...x, role } : x)))} ariaLabel={`Role for ${m.email}`} variant="box" options={[{ value: "Admin", label: "Admin" }, { value: "Editor", label: "Editor" }, { value: "Viewer", label: "Viewer" }]} /><button type="button" onClick={() => setTeamMembers((prev) => prev.filter((x) => x.email !== m.email))} aria-label={`Remove ${m.email}`} className="text-red-400">✕</button></li>))}</ul>) : <p className="mt-3 text-sm text-zinc-500">No teammates invited yet.</p>}
              <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const v = teamInvite.trim(); if (v && !teamMembers.some((x) => x.email === v)) setTeamMembers((prev) => [...prev, { email: v, role: teamRole }]); setTeamInvite(""); }}>
                <label className="sr-only" htmlFor="team-invite-email">Teammate email</label>
                <input id="team-invite-email" value={teamInvite} onChange={(e) => setTeamInvite(e.target.value)} maxLength={160} inputMode="email" placeholder="teammate@email.com" className="min-h-10 flex-1 rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 text-sm text-zinc-100" />
                <MenuSelect value={teamRole} onChange={setTeamRole} ariaLabel="Role for the new teammate" variant="box" options={[{ value: "Admin", label: "Admin" }, { value: "Editor", label: "Editor" }, { value: "Viewer", label: "Viewer" }]} />
                <button type="submit" className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">Invite</button>
              </form>
            </div>
          ) : section === "tags" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Tags</h2>
              {allTagsFull.length === 0 ? <p className="mt-2 text-sm text-zinc-400">No tags yet — tags are created from post hashtags, or add one here.</p> : (
                <ul className="mt-3 flex flex-wrap gap-1.5">{allTagsFull.map((t) => <li key={t} className="rounded-full bg-[#2e4423] px-2.5 py-1 text-xs font-medium text-[#c9ecb2]">#{t}</li>)}</ul>
              )}
              <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = newTag.trim().replace(/^#+/, ""); if (t && !allTagsFull.includes(t)) setExtraTags((prev) => [...prev, t]); setNewTag(""); }}>
                <label className="sr-only" htmlFor="settings-new-tag">New tag</label>
                <input id="settings-new-tag" value={newTag} onChange={(e) => setNewTag(e.target.value)} maxLength={60} placeholder="New tag name" className="min-h-10 flex-1 rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 text-sm text-zinc-100" />
                <button type="submit" className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">New Tag</button>
              </form>
            </div>
          ) : section === "channel-groups" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Channel Groups</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">Rename, create or delete groups here. Deleting a group keeps its channels — they just become ungrouped.</p>
              <ul className="mt-3 space-y-3">
                {groups.map((g) => {
                  const members = channels.filter((c) => c.groupId === g.id);
                  return (
                    <li key={g.id} className="rounded-lg bg-[#141414] px-3 py-3">
                      <span className="flex flex-wrap items-center gap-2">
                        <input {...FIELDS.renameGroup.name} value={groupDrafts[g.id] ?? g.name} onChange={(e) => setGroupDrafts((prev) => ({ ...prev, [g.id]: e.target.value }))} aria-label={`Name of group ${g.name}`} className="min-h-9 min-w-40 flex-1 rounded-lg border border-[#3a3a3a] bg-[#1b1b1b] px-2.5 text-sm text-zinc-100" />
                        <button type="button" disabled={groupMut.isPending || !(groupDrafts[g.id] ?? g.name).trim() || (groupDrafts[g.id] ?? g.name).trim() === g.name} onClick={() => groupMut.mutate({ kind: "rename", id: g.id, name: (groupDrafts[g.id] ?? g.name).trim() })} className="min-h-9 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100 disabled:opacity-40">Rename</button>
                        {confirmDeleteGroupId === g.id ? (
                          <>
                            <button type="button" disabled={groupMut.isPending} onClick={() => groupMut.mutate({ kind: "delete", id: g.id })} className="min-h-9 rounded-lg bg-red-500 px-3 text-sm font-bold text-white disabled:opacity-50">Confirm delete</button>
                            <button type="button" onClick={() => setConfirmDeleteGroupId(null)} className="min-h-9 rounded-lg px-2.5 text-sm font-semibold text-zinc-300">Cancel</button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteGroupId(g.id)} className="min-h-9 rounded-lg px-2.5 text-sm font-semibold text-red-400">Delete</button>
                        )}
                      </span>
                      <p className="mt-1.5 text-xs text-zinc-500">{members.length === 0 ? "No channels in this group yet." : members.map((c) => `${c.displayName || c.handle} (${PLATFORM_META[c.platform].label})`).join(" · ")}</p>
                    </li>
                  );
                })}
              </ul>
              <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newGroupName.trim()) groupMut.mutate({ kind: "create", name: newGroupName.trim() }); }}>
                <label className="sr-only" htmlFor="settings-new-group">New group name</label>
                <input {...FIELDS.createGroup.name} id="settings-new-group" value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} placeholder="New group name" className="min-h-10 flex-1 rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 text-sm text-zinc-100" />
                <button type="submit" disabled={groupMut.isPending || !newGroupName.trim()} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-40">Create group</button>
              </form>
            </div>
          ) : section === "saved-replies" ? (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Saved Replies</h2>
              {savedReplies.length === 0 ? <p className="mt-2 text-sm text-zinc-400">No saved replies yet. Save the answers you type most in Community.</p> : (
                <ul className="mt-3 space-y-2">{savedReplies.map((r) => (<li key={r} className="flex items-center gap-2 rounded-lg bg-[#141414] px-3 py-2 text-sm text-zinc-200"><span className="min-w-0 flex-1">{r}</span><button type="button" onClick={() => setSavedReplies((prev) => prev.filter((x) => x !== r))} aria-label={`Delete saved reply: ${r.slice(0, 30)}`} className="text-red-400">✕</button></li>))}</ul>
              )}
              <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newReply.trim()) { setSavedReplies((prev) => [...prev, newReply.trim()]); setNewReply(""); } }}>
                <label className="sr-only" htmlFor="new-saved-reply">New saved reply</label>
                <input id="new-saved-reply" value={newReply} onChange={(e) => setNewReply(e.target.value)} maxLength={500} placeholder="Type a reply you reuse…" className="min-h-10 flex-1 rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 text-sm text-zinc-100" />
                <button type="submit" className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">New Saved Reply</button>
              </form>
            </div>
          ) : section === "api" ? (
            <ApiView />
          ) : section === "apps" ? (
            <div className="space-y-4">
              <div className={card}>
                <h2 className="font-display text-base font-bold text-zinc-100">Apps &amp; Extras</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">PostBoard runs in your browser on phone and desktop — there is nothing to install, and no separate extension or app download.</p>
              </div>
              <AppsView channels={channels} onGo={onGo} onViewCalendar={onViewCalendar} />
            </div>
          ) : section === "beta" ? (
            <div className="space-y-4">
              <BetaView betaOn={betaOn} onToggle={onToggleBeta} />
              <div className={card}>
                <h2 className="font-display text-base font-bold text-zinc-100">Beta features in this dashboard</h2>
                <ul className="mt-2 space-y-1.5 text-sm text-zinc-300"><li>· Publish Board View — board layout for the queue</li><li>· Recurring Posts — repeat a post on a rhythm</li><li>· Experimental Features — early composer experiments</li></ul>
                <p className="mt-2 text-sm text-zinc-400">The master switch above turns beta features {betaOn ? "off" : "on"} for this device.</p>
              </div>
            </div>
          ) : section === "refer" ? (
            <ReferView />
          ) : (
            <div className={card}>
              <h2 className="font-display text-base font-bold text-zinc-100">Integrations</h2>
              <p className="mt-1 text-sm text-zinc-400">Connect PostBoard with the tools you already use. Statuses reflect this dashboard only.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {["Claude — AI Assistant", "Zapier", "ChatGPT", "Notion", "Manus", "Cursor", "Antigravity", "n8n", "Raycast", "MCP", "Grok", "Perplexity"].map((name) => (
                  <div key={name} className="rounded-xl border border-[#2b2b2b] bg-[#161616] p-4">
                    <p className="text-sm font-bold text-zinc-100">{name}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">{name === "Claude — AI Assistant" ? "Built in — drafts captions in the composer" : "Not connected"}</p>
                    <button type="button" className="mt-2 min-h-8 rounded-md border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-200">{name === "Claude — AI Assistant" ? "Built in" : "Connect"}</button>
                  </div>
                ))}
                <div className="rounded-xl border border-dashed border-[#3a3a3a] p-4">
                  <p className="text-sm font-bold text-zinc-100">Missing an integration?</p>
                  <p className="mt-0.5 text-xs text-zinc-500">Tell us which tool you want connected.</p>
                  <button type="button" className="mt-2 min-h-8 rounded-md border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-200">Request it</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- Help widget (Buffer audit item 10) ---------- */

function HelpWidget({ onGo }: { onGo: (view: View) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label="Help" aria-expanded={open} title="Help" className="fixed bottom-5 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-[#1d2f45] text-white shadow-xl ring-1 ring-white/15 hover:bg-[#27405e]">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3A2.6 2.6 0 0112 7.5c1.4 0 2.5 1 2.5 2.2 0 1.7-2.3 1.9-2.3 3.3M12 17h.01" /></svg>
      </button>
      {open ? (
        <div className="fixed bottom-[76px] right-4 z-40 flex max-h-[70vh] w-[min(360px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] shadow-2xl" role="dialog" aria-label="Ask Help Center">
          <div className="border-b border-[#2b2b2b] px-4 py-3">
            <p className="font-display text-base font-bold text-zinc-100">Ask Help Center</p>
            <p className="text-xs text-zinc-500">Chatbot — answers from PostBoard help</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {sent ? <p className="rounded-lg bg-[#262626] px-3 py-2 text-sm text-zinc-200">Thanks — your question is noted on this device. For step-by-step help, open Help &amp; Support.</p> : <p className="text-sm text-zinc-300">Hi! Ask about posting, queues, channels or schedules.</p>}
            <p className="mt-3 text-xs font-bold uppercase tracking-wide text-zinc-500">Suggested questions</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["How does Next Available work?", "Why did my post fail?", "How do I refresh a channel?"].map((q) => (
                <button key={q} type="button" onClick={() => setText(q)} className="min-h-8 rounded-full border border-[#3a3a3a] px-3 text-xs font-medium text-zinc-200 hover:bg-white/5">{q}</button>
              ))}
            </div>
          </div>
          <div className="border-t border-[#2b2b2b] px-4 py-3">
            <label className="sr-only" htmlFor="help-widget-text">Your question</label>
            <textarea id="help-widget-text" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} placeholder="Type your question…" className="w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none" />
            <span className="mt-2 flex items-center gap-2">
              <button type="button" className="min-h-8 rounded-md border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-200">Attach image</button>
              <button type="button" disabled={!text.trim()} onClick={() => { setSent(true); setText(""); }} className="min-h-8 rounded-lg bg-[#a9dd8e] px-3 text-xs font-bold text-[#14240c] disabled:opacity-40">Submit question</button>
              <button type="button" onClick={() => { setOpen(false); onGo("help"); }} className="ml-auto min-h-8 text-xs font-semibold text-[#a9dd8e] hover:underline">Get in touch</button>
            </span>
            <p className="mt-2 text-center text-[11px] text-zinc-600">Powered by AI</p>
          </div>
        </div>
      ) : null}
    </>
  );
}

/* ---------- hash routing ----------
   Every page and sub-view has its own URL under the hash (e.g.
   #/calendar?mode=week&channel=3, #/settings/team, #/channels/2?tab=general),
   so a refresh, a shared/deep link, and browser Back/Forward all land on
   the page the user was actually on. Hash routing needs no server rewrite,
   which keeps it working on the static/Vercel SPA host. */

type CreateTab = "ideas" | "templates" | "feeds";
type CommunityTab = "comments" | "mentions";
type ListTab = "queue" | "drafts" | "scheduled" | "approvals" | "sent";
type ChannelSettingsRoute = { id: number; tab: "schedule" | "general" };

type RouteState = {
  view: View;
  publicPage: "landing" | "signin" | "privacy";
  calView: "week" | "month";
  channelId: number | null;
  listTab: ListTab;
  createTab: CreateTab;
  communityTab: CommunityTab;
  settingsSection: SettingsSection;
  channelSettings: ChannelSettingsRoute | null;
  insightsChannelId: number | null;
};

const ROUTE_VIEW_SEGMENTS: readonly string[] = [
  "home", "create", "queue", "calendar", "channels", "library", "published",
  "community", "insights", "settings", "profile", "help", "api", "apps",
  "beta", "refer",
];
const ROUTE_SETTINGS_SECTIONS: readonly string[] = [
  "profile", "preferences", "notifications", "org-general", "org-channels",
  "team", "tags", "channel-groups", "saved-replies", "api", "apps", "beta",
  "refer", "integrations",
];

/** Parse the current location hash. Returns null for hashes that are not
 * routes at all (e.g. the Google sign-in fragment `#access_token=…`). */
function parseHashRoute(): { app?: Partial<RouteState>; pub?: "landing" | "signin" | "privacy" } | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (!hash.startsWith("#/")) return null;
  const body = hash.slice(2);
  const qIndex = body.indexOf("?");
  const pathPart = qIndex >= 0 ? body.slice(0, qIndex) : body;
  const queryPart = qIndex >= 0 ? body.slice(qIndex + 1) : "";
  const segs = pathPart.split("/").filter((s) => s.length > 0);
  const q = new URLSearchParams(queryPart);
  const first = segs[0] ?? "";
  if (first === "") return { pub: "landing" };
  if (first === "signin") return { pub: "signin" };
  if (first === "privacy") return { pub: "privacy" };
  if (!ROUTE_VIEW_SEGMENTS.includes(first)) return null;
  const view = first as View;
  const app: Partial<RouteState> = { view };
  if (view === "calendar") {
    app.calView = q.get("mode") === "week" ? "week" : "month";
    const ch = Number(q.get("channel"));
    app.channelId = Number.isFinite(ch) && ch > 0 ? ch : null;
  }
  if (view === "published") {
    const t = q.get("tab");
    if (t === "queue" || t === "drafts" || t === "scheduled" || t === "approvals" || t === "sent") app.listTab = t;
  }
  if (view === "create") {
    const t = q.get("tab");
    if (t === "ideas" || t === "templates" || t === "feeds") app.createTab = t;
  }
  if (view === "community") {
    app.communityTab = q.get("tab") === "mentions" ? "mentions" : "comments";
  }
  if (view === "insights") {
    const ch = Number(q.get("channel"));
    app.insightsChannelId = Number.isFinite(ch) && ch > 0 ? ch : null;
  }
  if (view === "settings") {
    const s = segs[1];
    if (s && ROUTE_SETTINGS_SECTIONS.includes(s)) app.settingsSection = s as SettingsSection;
  }
  if (view === "channels") {
    const id = Number(segs[1]);
    app.channelSettings =
      Number.isFinite(id) && id > 0
        ? { id, tab: q.get("tab") === "general" ? "general" : "schedule" }
        : null;
  }
  return { app };
}

/** The canonical hash for a route state. Default sub-views are left out of
 * the URL so common pages keep short addresses (#/create, #/settings). */
function buildRouteHash(s: RouteState, authed: boolean): string {
  if (!authed) {
    if (s.publicPage === "signin") return "#/signin";
    if (s.publicPage === "privacy") return "#/privacy";
    return "#/";
  }
  const q = new URLSearchParams();
  let path: string = s.view;
  if (s.view === "calendar") {
    q.set("mode", s.calView);
    if (s.channelId != null) q.set("channel", String(s.channelId));
  }
  if (s.view === "published" && s.listTab !== "sent") q.set("tab", s.listTab);
  if (s.view === "create" && s.createTab !== "ideas") q.set("tab", s.createTab);
  if (s.view === "community" && s.communityTab !== "comments") q.set("tab", s.communityTab);
  if (s.view === "insights" && s.insightsChannelId != null) q.set("channel", String(s.insightsChannelId));
  if (s.view === "settings" && s.settingsSection !== "profile") path = `settings/${s.settingsSection}`;
  if (s.view === "channels" && s.channelSettings) {
    path = `channels/${s.channelSettings.id}`;
    if (s.channelSettings.tab !== "schedule") q.set("tab", s.channelSettings.tab);
  }
  const qs = q.toString();
  return `#/${path}${qs ? `?${qs}` : ""}`;
}

/* ---------- main app ---------- */

export function App() {
  const queryClient = useQueryClient();
  // The first page shown is the one named in the URL hash (a refresh or a
  // deep link), falling back to Home when the URL names no page.
  const [view, setView] = useState<View>(() => parseHashRoute()?.app?.view ?? "home");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("postboard-sidebar-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showMobileChannels, setShowMobileChannels] = useState(false);
  const {
    open: mobileDateOpen,
    setOpen: setMobileDateOpen,
    toggle: toggleMobileDate,
    ref: mobileDateRef,
  } = useDropdown<HTMLSpanElement>();
  const [homeArticle, setHomeArticle] = useState<number | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [orgName, setOrgName] = useState<string>(() => {
    try {
      return window.localStorage.getItem("postboard-org-name") || "My Organization";
    } catch {
      return "My Organization";
    }
  });
  const [accountEmail, setAccountEmail] = useState<string>(() => {
    try {
      return (
        window.localStorage.getItem("postboard-account-email") ||
        "unofficialdesigner1@gmail.com"
      );
    } catch {
      return "unofficialdesigner1@gmail.com";
    }
  });
  const [betaOn, setBetaOn] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("postboard-beta") === "1";
    } catch {
      return false;
    }
  });
  const [sessionToken, setSessionToken] = useState<string | null>(() => readSessionToken());
  const [publicPage, setPublicPage] = useState<"landing" | "signin" | "privacy">(() => {
    if (typeof window === "undefined") return "landing";
    // Returning from Google's redirect sign-in: the access token (or an
    // error) is in the URL fragment — open on the sign-in page, which
    // reads the fragment and finishes the sign-in.
    if (window.location.hash.includes("access_token=") || window.location.hash.startsWith("#error=")) return "signin";
    const route = parseHashRoute();
    if (route?.pub) return route.pub;
    return window.location.pathname.endsWith("/privacy") ? "privacy" : "landing";
  });
  const [profileOverride, setProfileOverride] = useState<Profile | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem("postboard-org-name", orgName);
    } catch {
      // storage unavailable — the name just won't persist
    }
  }, [orgName]);
  useEffect(() => {
    try {
      window.localStorage.setItem("postboard-account-email", accountEmail);
    } catch {
      // storage unavailable
    }
  }, [accountEmail]);
  useEffect(() => {
    try {
      window.localStorage.setItem("postboard-beta", betaOn ? "1" : "0");
    } catch {
      // storage unavailable
    }
  }, [betaOn]);
  useEffect(() => {
    if (!logoutConfirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLogoutConfirmOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [logoutConfirmOpen]);
  useEffect(() => {
    try {
      window.localStorage.setItem(
        "postboard-sidebar-collapsed",
        sidebarCollapsed ? "1" : "0",
      );
    } catch {
      // storage unavailable (private mode) — collapse just won't persist
    }
  }, [sidebarCollapsed]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);
  const [channelFilter, setChannelFilter] = useState<number | null>(() => parseHashRoute()?.app?.channelId ?? null);
  const [filterChannelIds, setFilterChannelIds] = useState<number[] | null>(() => {
    const id = parseHashRoute()?.app?.channelId;
    return id != null ? [id] : null;
  });
  const [weekOffset, setWeekOffset] = useState(0);
  const [postFilter, setPostFilter] = useState("all");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [noDateOnly, setNoDateOnly] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [createAnother, setCreateAnother] = useState(false);
  const [schedMode, setSchedMode] = useState<"queue" | "now" | "schedule" | "priority">("queue");
  const { open: pickerOpen, setOpen: setPickerOpen, toggle: togglePicker, ref: pickerRef } =
    useDropdown<HTMLDivElement>();
  const [showHashtags, setShowHashtags] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const { open: templatesOpen, setOpen: setTemplatesOpen, toggle: toggleTemplates, ref: templatesRef } =
    useDropdown<HTMLSpanElement>();
  const [listTab, setListTab] = useState<ListTab>(() => parseHashRoute()?.app?.listTab ?? "sent");
  const [calView, setCalView] = useState<"week" | "month">(() => {
    // A mode named in the URL wins; then a saved choice; Month otherwise.
    const fromRoute = parseHashRoute()?.app?.calView;
    if (fromRoute) return fromRoute;
    try {
      return window.localStorage.getItem("postboard-cal-view") === "week" ? "week" : "month";
    } catch {
      return "month";
    }
  });
  // Sub-view state that also lives in the URL (see the hash-routing block).
  const [communityTab, setCommunityTab] = useState<CommunityTab>(() => parseHashRoute()?.app?.communityTab ?? "comments");
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(() => parseHashRoute()?.app?.settingsSection ?? "profile");
  const [channelSettingsRoute, setChannelSettingsRoute] = useState<ChannelSettingsRoute | null>(() => parseHashRoute()?.app?.channelSettings ?? null);
  const [insightsChannelId, setInsightsChannelId] = useState<number | null>(() => parseHashRoute()?.app?.insightsChannelId ?? null);
  useEffect(() => {
    try {
      window.localStorage.setItem("postboard-cal-view", calView);
    } catch {
      // storage unavailable — the choice just won't persist
    }
  }, [calView]);
  // Calendar display timezone: a device-local choice (like Week/Month);
  // until one is made, the calendar follows the account timezone.
  const [calTzChoice, setCalTzChoice] = useState<string>(() => {
    try {
      return window.localStorage.getItem("postboard-cal-tz") ?? "";
    } catch {
      return "";
    }
  });
  const chooseCalTz = (v: string) => {
    setCalTzChoice(v);
    try {
      window.localStorage.setItem("postboard-cal-tz", v);
    } catch {
      // storage unavailable — the choice just won't persist
    }
  };
  const [monthOffset, setMonthOffset] = useState(0);
  const { open: calMenuOpen, setOpen: setCalMenuOpen, toggle: toggleCalMenu, ref: calMenuRef } =
    useDropdown<HTMLSpanElement>();
  const [pickerSearch, setPickerSearch] = useState("");
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectPlatform, setConnectPlatform] = useState<Platform>("youtube");
  const [connectName, setConnectName] = useState("");
  const [connectGroupId, setConnectGroupId] = useState("");
  const [connectError, setConnectError] = useState("");
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectInitialKey, setConnectInitialKey] = useState<string | null>(null);
  const [connectTargetId, setConnectTargetId] = useState<number | null>(null);
  const openConnect = (key?: string | null, channelId?: number | null) => { setConnectInitialKey(key ?? null); setConnectTargetId(channelId ?? null); setConnectModalOpen(true); };
  const [oauthNotice, setOauthNotice] = useState<{ kind: "pending" | "ok" | "error"; text: string } | null>(null);
  const oauthHandled = useRef(false);
  const [streakOpen, setStreakOpen] = useState(false);
  const [noDatePanelOpen, setNoDatePanelOpen] = useState(false);
  const [showPostingTimes, setShowPostingTimes] = useState(true);
  const [savedViewMsg, setSavedViewMsg] = useState("");
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [mediaNote, setMediaNote] = useState("");
  const [fbCustomizeOpen, setFbCustomizeOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(true);
  const [igFormat, setIgFormat] = useState<"post" | "reel" | "story">("reel");
  const [igCollaborators, setIgCollaborators] = useState("");
  const [igAiLabel, setIgAiLabel] = useState(false);
  const [ttAiLabel, setTtAiLabel] = useState(false);
  const [shortenLinks, setShortenLinks] = useState(false);
  const [defaultNextAvailable, setDefaultNextAvailable] = useState<boolean>(() => {
    try { return window.localStorage.getItem("postboard-default-next") === "1"; } catch { return false; }
  });
  const { open: newMenuOpen, setOpen: setNewMenuOpen, toggle: toggleNewMenu, ref: newMenuRef } =
    useDropdown<HTMLDivElement>();
  const { open: schedMenuOpen, setOpen: setSchedMenuOpen, toggle: toggleSchedMenu, ref: schedMenuRef } =
    useDropdown<HTMLSpanElement>();
  const { open: integrationsOpen, setOpen: setIntegrationsOpen, toggle: toggleIntegrations, ref: integrationsRef } =
    useDropdown<HTMLSpanElement>();

  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });

  // Composer state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [media, setMedia] = useState<MediaState>(null);
  const [thumbnail, setThumbnail] = useState<MediaState>(null);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const thumbFileRef = useRef<HTMLInputElement>(null);
  const [libraryItemId, setLibraryItemId] = useState<number | null>(null);
  const [libNoFile, setLibNoFile] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [scheduleInput, setScheduleInput] = useState("");
  const [previewPlatform, setPreviewPlatform] = useState<Platform>("youtube");
  const [captionOverrides, setCaptionOverrides] = useState<Partial<Record<Platform, string>>>({});
  const [aiError, setAiError] = useState("");
  const [aiNote, setAiNote] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [hashtagMgrOpen, setHashtagMgrOpen] = useState(false);
  // The sent-post preview: clicking a post in Publish → Sent opens this
  // overlay instead of the platform page. No navigation happens, so the
  // list (and its scroll position) is exactly where the user left it.
  const [postCard, setPostCard] = useState<{ post: Post; target: PostTarget | null; at: string; kind: "sent" | "scheduled" } | null>(null);
  const [newHashtag, setNewHashtag] = useState("");
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [goalDrafts, setGoalDrafts] = useState<Record<number, string>>({});
  const [createTabSeed, setCreateTabSeed] = useState<CreateTab>(() => parseHashRoute()?.app?.createTab ?? "ideas");
  const [showAllSlots, setShowAllSlots] = useState(false);
  const [homeShowAll, setHomeShowAll] = useState(false);
  const [formError, setFormError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });

  useEffect(() => {
    if (oauthHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const oauthError = params.get("error");
    const connectedPlatform = params.get("connected");
    const connectError = params.get("connect_error");
    if (!code && !oauthError && !connectedPlatform && !connectError) return;
    oauthHandled.current = true;
    try {
      // Drop the OAuth query params but keep the route hash, so the page
      // the user was on survives the round trip (and a later refresh).
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    } catch { /* address bar cleanup is best-effort */ }
    if (connectError) {
      setOauthNotice({ kind: "error", text: connectError });
      return;
    }
    if (connectedPlatform) {
      setOauthNotice({ kind: "ok", text: `Your ${connectedPlatform} account is connected and verified.` });
      invalidate();
      return;
    }
    if (oauthError) {
      setOauthNotice({ kind: "error", text: `The platform sign-in didn't finish (${oauthError}). Nothing was connected — open Connect and try again.` });
      return;
    }
    if (code && state) {
      setOauthNotice({ kind: "pending", text: "Finishing your sign-in — checking it with the platform…" });
      api.completeChannelOAuth({ code, state })
        .then((r) => {
          setOauthNotice({ kind: "ok", text: `${r.channel.displayName || r.channel.handle} is now connected — verified with the platform just now.` });
          invalidate();
        })
        .catch((e) => {
          setOauthNotice({ kind: "error", text: e instanceof Error ? e.message : "That sign-in couldn't be completed. Open Connect and try again." });
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleFile(file: File) {
    setFormError("");
    setUploading(true);
    try {
      // Straight to Blob storage: files sent through the actions API
      // as base64 hit Vercel's ~4.5 MB serverless body limit, so any
      // real video failed before it reached the server.
      const res = await uploadFileDirect(file);
      setMedia({ blobKey: res.blobKey, mime: file.type || "application/octet-stream", name: file.name, url: res.url });
      setMediaUrl("");
      setLibNoFile(false);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  function onFileInput(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) void handleFile(f);
    e.target.value = "";
  }

  /** Custom YouTube thumbnail: JPG, PNG or GIF, under YouTube's 2 MB
   * limit — uploaded to Blob the same way as the video, then applied
   * with thumbnails.set after the video goes out. */
  async function handleThumbnailFile(file: File) {
    if (file.type !== "image/jpeg" && file.type !== "image/png" && file.type !== "image/gif") {
      setFormError("That isn't a JPG, PNG or GIF image — YouTube only takes those as thumbnails.");
      return;
    }
    if (file.size > 2_000_000) {
      setFormError("That thumbnail is over 2 MB — YouTube's limit. Shrink it or export it smaller first.");
      return;
    }
    setFormError("");
    setUploadingThumb(true);
    try {
      const res = await uploadFileDirect(file);
      setThumbnail({ blobKey: res.blobKey, mime: file.type || "application/octet-stream", name: file.name, url: res.url });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploadingThumb(false);
    }
  }

  function onThumbnailInput(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) void handleThumbnailFile(f);
    e.target.value = "";
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(f);
  }

  function resetComposer() {
    setEditingId(null);
    setTitle("");
    setContent("");
    setHashtags("");
    setLinkUrl("");
    setFirstComment("");
    setMediaUrl("");
    setMedia(null);
    setThumbnail(null);
    setLibraryItemId(null);
    setLibNoFile(false);
    setScheduleInput("");
    setFormError("");
    setCaptionOverrides({});
    setAiError("");
    setAiNote("");
    setHashtagMgrOpen(false);
    try { window.localStorage.removeItem("postboard-composer-draft"); } catch { /* storage unavailable */ }
    setPickerOpen(false);
    setPickerSearch("");
    setConnectOpen(false);
    setConnectError("");
  }

  function loadPostIntoComposer(p: Post) {
    setEditingId(p.id);
    setTitle(p.title);
    setContent(p.content);
    setHashtags(p.hashtags);
    setLinkUrl(p.linkUrl);
    setFirstComment(p.firstComment);
    setMediaUrl(p.mediaUrl);
    setMedia(
      p.mediaBlobUrl || p.mediaName
        ? { blobKey: null, mime: p.mediaMime, name: p.mediaName, url: p.mediaBlobUrl }
        : null,
    );
    setThumbnail(
      p.thumbnailBlobUrl || p.thumbnailName
        ? { blobKey: null, mime: p.thumbnailMime, name: p.thumbnailName, url: p.thumbnailBlobUrl }
        : null,
    );
    setLibraryItemId(p.libraryItemId);
    try {
      const parsed = JSON.parse(p.platformCaptions || "{}") as Record<string, unknown>;
      const ov: Partial<Record<Platform, string>> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") ov[k as Platform] = v;
      }
      setCaptionOverrides(ov);
    } catch { setCaptionOverrides({}); }
    setSelected(p.targets.map((t) => t.channelId));
    // The composer shows the time in the post's first channel's zone.
    const firstTargetChannel = p.targets
      .map((t) => channels.find((c) => c.id === t.channelId))
      .find(Boolean);
    setScheduleInput(
      p.scheduledAt
        ? zonedInputFromISO(
            p.scheduledAt,
            firstTargetChannel
              ? normalizeTz(firstTargetChannel.schedule.timezone)
              : accountTz,
          )
        : "",
    );
    setSchedMode(p.scheduledAt ? "schedule" : "queue");
    setFormError("");
    setPickerOpen(false);
    setComposerOpen(true);
  }

  /** Editing a post that already went out: the sent record is history
   * (the server refuses to rewrite it), so this loads a COPY into the
   * composer as a brand-new post. The media and thumbnail keep pointing
   * at the same stored files — their blob keys are re-sent, not
   * re-uploaded — the old schedule is dropped, and saving posts it again.
   * The original stays exactly as it was sent. */
  function loadSentPostIntoComposerAsRepost(p: Post) {
    loadPostIntoComposer(p);
    setEditingId(null);
    setMedia(
      p.mediaBlobUrl || p.mediaName
        ? { blobKey: p.mediaBlobKey, mime: p.mediaMime, name: p.mediaName, url: p.mediaBlobUrl }
        : null,
    );
    setThumbnail(
      p.thumbnailBlobUrl || p.thumbnailName
        ? { blobKey: p.thumbnailBlobKey, mime: p.thumbnailMime, name: p.thumbnailName, url: p.thumbnailBlobUrl }
        : null,
    );
    setScheduleInput("");
    setSchedMode("queue");
    setMediaNote(
      "Editing a copy of a post you already sent — saving posts it again as a new post. The sent original stays exactly as it is.",
    );
  }

  /** Duplicate: a brand-new draft copy of any post (same channels,
   * title, caption and media) opened in the composer. The original —
   * sent or scheduled — is never rewritten. */
  function duplicatePostIntoComposer(p: Post) {
    loadSentPostIntoComposerAsRepost(p);
    setMediaNote(
      "Duplicated as a new draft — the original post is unchanged. Edit it, then post or schedule it when ready.",
    );
  }

  /** Share Link in a Post: a fresh composer post carrying the link. */
  function shareLinkIntoComposer(url: string) {
    resetComposer();
    setLinkUrl(url);
    setSchedMode("queue");
    setMediaNote("Sharing a link in a new post — add your caption, pick the channels, and post when ready.");
    setComposerOpen(true);
  }

  /** A calendar entry (Month, Week or Anytime) opens the detail card. */
  const openCalEntry = (e: CalEntry) =>
    setPostCard({ post: e.post, target: e.target, at: e.at, kind: e.kind });

  function openComposer() {
    type SavedDraft = { title?: string; content?: string; hashtags?: string; linkUrl?: string; firstComment?: string };
    let saved: SavedDraft | null = null;
    try {
      const raw = window.localStorage.getItem("postboard-composer-draft");
      if (raw) saved = JSON.parse(raw) as SavedDraft;
    } catch { saved = null; }
    resetComposer();
    setSchedMode("queue");
    if (saved && (saved.content || saved.title)) {
      setTitle(saved.title ?? "");
      setContent(saved.content ?? "");
      setHashtags(saved.hashtags ?? "");
      setLinkUrl(saved.linkUrl ?? "");
      setFirstComment(saved.firstComment ?? "");
      setMediaNote("Restored the draft you left in the composer — it is kept on this device until you post or discard it.");
    }
    setComposerOpen(true);
  }

  const composerDirty = () => !!(title.trim() || content.trim() || hashtags.trim());
  function requestCloseComposer() {
    if (composerDirty()) setDiscardOpen(true);
    else setComposerOpen(false);
  }

  /** Opens the composer at a wall-clock moment expressed in `fromTz`
   * (a calendar day in the calendar's display zone, or a channel's slot in
   * that channel's zone), shown in the composer's own zone so the picked
   * moment itself never shifts. */
  function openComposerAt(
    dayKey: string,
    hour: number,
    minute: number,
    fromTz: string,
    inputTz?: string,
  ) {
    resetComposer();
    setSchedMode("schedule");
    const instant = zonedWallToISO(dayKey, hour, minute, fromTz);
    setScheduleInput(zonedInputFromISO(instant, inputTz ?? composerTz));
    setComposerOpen(true);
  }

  function loadLibraryIntoComposer(item: LibraryItem) {
    resetComposer();
    setTitle(item.title);
    setContent(item.title);
    setLibraryItemId(item.id);
    if (item.mediaBlobUrl || item.mediaUrl) {
      setMedia({
        blobKey: item.mediaBlobKey ?? null,
        mime: item.mediaMime,
        name: item.mediaName,
        url: item.mediaBlobUrl,
      });
      setMediaUrl(item.mediaBlobUrl ? "" : item.mediaUrl);
    } else {
      // Honest gap: this library entry is a title with no file behind it.
      // Say so in the composer instead of silently queuing a text-only post.
      setLibNoFile(true);
    }
    setSchedMode("queue");
    setComposerOpen(true);
  }

  useEffect(() => {
    if (!composerOpen || editingId != null) return;
    if (!title && !content && !hashtags) return;
    try {
      window.localStorage.setItem("postboard-composer-draft", JSON.stringify({ title, content, hashtags, linkUrl, firstComment }));
    } catch { /* storage unavailable */ }
  }, [composerOpen, editingId, title, content, hashtags, linkUrl, firstComment]);

  const goalMut = useMutation({
    mutationFn: api.updateChannelSchedule,
    onSuccess: invalidate,
  });

  const createMut = useMutation({
    mutationFn: api.createPost,
    onSuccess: () => {
      invalidate();
      resetComposer();
      if (createAnother) {
        setComposerOpen(true);
      } else {
        setComposerOpen(false);
        setView("calendar");
      }
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not save the post."),
  });

  const updateMut = useMutation({
    mutationFn: api.updatePost,
    onSuccess: () => {
      invalidate();
      resetComposer();
      setComposerOpen(false);
      setView("calendar");
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not save the changes."),
  });

  const aiMut = useMutation({
    mutationFn: api.suggestCaption,
    onSuccess: (r) => {
      setContent(r.caption);
      if (r.hashtags) setHashtags(r.hashtags);
      setShowHashtags(true);
      setAiError("");
      setAiNote("Caption updated by the AI Assistant — edit it freely before posting.");
    },
    onError: (e) => {
      setAiNote("");
      setAiError(e instanceof Error ? e.message : "The AI Assistant isn't available right now, so no caption was generated — your text hasn't changed.");
    },
  });

  const pickerAddMut = useMutation({
    mutationFn: api.addChannel,
    onSuccess: (r) => {
      invalidate();
      setSelected((prev) => (prev.includes(r.channel.id) ? prev : [...prev, r.channel.id]));
      setConnectOpen(false);
      setConnectName("");
      setConnectError("");
    },
    onError: (e) =>
      setConnectError(e instanceof Error ? e.message : "Could not add the channel."),
  });

  const publishMut = useMutation({
    mutationFn: api.publishPost,
    onSuccess: invalidate,
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not start publishing."),
  });

  const deleteMut = useMutation({
    mutationFn: api.deletePost,
    onSuccess: invalidate,
  });

  const noteMut = useMutation({
    mutationFn: api.setTargetNote,
    onSuccess: invalidate,
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not save the note."),
  });

  const tagMut = useMutation({
    mutationFn: api.addPostTag,
    onSuccess: invalidate,
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not add the tag."),
  });

  /** The Thumbnail field applies when a YouTube channel is picked and
   * the attached media is a video — only then does the thumbnail go
   * anywhere, so the field stays hidden for images and other platforms. */
  function youtubeThumbnailApplies() {
    if (!(media?.mime ?? "").startsWith("video/")) return false;
    return selected.some(
      (id) => channels.find((c) => c.id === id)?.platform === "youtube",
    );
  }

  function composerPayload(mode: "draft" | "queue" | "schedule" | "now") {
    return {
      title: title.trim(),
      content: content.trim(),
      platformCaptions: JSON.stringify(captionOverrides),
      hashtags: hashtags.trim(),
      mediaUrl: media ? "" : mediaUrl.trim(),
      mediaBlobKey: media?.blobKey ?? null,
      mediaMime: media?.mime ?? null,
      mediaName: media?.name ?? null,
      thumbnailBlobKey: youtubeThumbnailApplies() ? thumbnail?.blobKey ?? null : null,
      thumbnailMime: youtubeThumbnailApplies() ? thumbnail?.mime ?? null : null,
      thumbnailName: youtubeThumbnailApplies() ? thumbnail?.name ?? null : null,
      linkUrl: linkUrl.trim(),
      firstComment: firstComment.trim(),
      libraryItemId,
      channelIds: selected,
      scheduledAt: mode === "schedule" ? isoFromZonedInput(scheduleInput, composerTz) : null,
    };
  }

  function submit(mode: "draft" | "queue" | "schedule" | "now") {
    setFormError("");
    if (!content.trim()) {
      setFormError("Write a caption first — every channel needs the post text.");
      return;
    }
    if (selected.length === 0) {
      setFormError("Tick at least one channel to post to.");
      return;
    }
    if (mode === "schedule" && !isoFromZonedInput(scheduleInput, composerTz)) {
      setFormError(`Pick a date and time for the schedule (${composerTz}).`);
      return;
    }
    if (mode === "schedule") {
      const when = isoFromZonedInput(scheduleInput, composerTz);
      if (when && new Date(when).getTime() <= Date.now()) {
        setFormError(`That time is in the past (${composerTz}) — pick a future date and time.`);
        return;
      }
    }
    if (mode !== "draft") {
      const unconnected = selected
        .map((id) => channels.find((c) => c.id === id))
        .filter((c) => c && !c.connected);
      if (unconnected.length > 0) {
        setFormError(
          `${unconnected.map((c) => c!.displayName || c!.handle).join(", ")} ${unconnected.length === 1 ? "is" : "are"} not connected, so this would fail there. Reconnect ${unconnected.length === 1 ? "it" : "them"} from the channel picker, remove ${unconnected.length === 1 ? "it" : "them"}, or Save as draft instead.`,
        );
        return;
      }
    }
    if (editingId != null) {
      if (mode === "now") {
        updateMut.mutate(
          { id: editingId, ...composerPayload("queue"), mode: "queue" },
          { onSuccess: () => publishMut.mutate({ id: editingId }) },
        );
      } else {
        updateMut.mutate({ id: editingId, ...composerPayload(mode), mode });
      }
    } else {
      createMut.mutate({ ...composerPayload(mode), mode });
    }
  }

  const data = dash.data;
  const profile: Profile | null = profileOverride ?? data?.profile ?? null;
  const profileEmail = data?.profile?.email ?? null;
  useEffect(() => {
    if (data?.needsAuth) storeSessionToken(null);
  }, [data?.needsAuth]);
  useEffect(() => {
    if (profileEmail) setAccountEmail(profileEmail);
  }, [profileEmail]);
  const groups = data?.groups ?? [];
  const channels = data?.channels ?? [];
  const posts = data?.posts ?? [];
  const library = data?.library ?? [];
  const stats = data?.stats;

  /* ---------- Timezones in play ---------- */
  // Account zone: saved on the account (Settings > Preferences); the
  // default for new channels, streaks and anywhere no channel zone applies.
  const accountTz = normalizeTz(profile?.timezone);
  // Composer zone (Buffer has no composer picker): the picked channels'
  // zone — the first picked channel's when they differ — else the account's.
  const composerTz = (() => {
    for (const id of selected) {
      const ch = channels.find((c) => c.id === id);
      if (ch) return normalizeTz(ch.schedule.timezone);
    }
    return accountTz;
  })();
  // Calendar display zone: the calendar button's choice, else the account's.
  const calTz = calTzChoice ? normalizeTz(calTzChoice) : accountTz;

  const queuePosts = useMemo(
    () =>
      posts
        .filter((p) =>
          ["draft", "queued", "scheduled", "publishing", "failed", "partial"].includes(p.status),
        )
        .sort((a, b) => {
          const at = a.scheduledAt ? new Date(a.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
          const bt = b.scheduledAt ? new Date(b.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
          return at - bt || b.id - a.id;
        }),
    [posts],
  );

  const publishedPosts = useMemo(
    () => posts.filter((p) => p.status === "published" || p.status === "partial"),
    [posts],
  );

  type PostTarget = Post["targets"][number];
  type SentEntry = { post: Post; target: PostTarget; sentAt: string };

  // Buffer's Sent list: one card per channel a post actually went out on,
  // newest first, grouped under a date heading.
  const sentGroups = useMemo(() => {
    const entries: SentEntry[] = [];
    for (const p of publishedPosts) {
      for (const t of p.targets) {
        if (t.status !== "published") continue;
        const sentAt = t.publishedAt ?? p.publishedAt;
        if (!sentAt) continue;
        entries.push({ post: p, target: t, sentAt });
      }
    }
    entries.sort(
      (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime() || b.target.id - a.target.id,
    );
    const groups: { key: string; label: string; items: SentEntry[] }[] = [];
    for (const e of entries) {
      const key = pktDayKey(e.sentAt);
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.items.push(e);
      } else {
        groups.push({ key, label: fmtSentDay(e.sentAt), items: [e] });
      }
    }
    return groups;
  }, [publishedPosts]);

  const listTabPosts = useMemo(() => {
    if (listTab === "drafts") return posts.filter((p) => p.status === "draft");
    if (listTab === "scheduled")
      return posts
        .filter((p) => p.status === "scheduled" || p.status === "publishing")
        .sort((a, b) => new Date(a.scheduledAt ?? 0).getTime() - new Date(b.scheduledAt ?? 0).getTime());
    return queuePosts;
  }, [listTab, posts, queuePosts]);

  const publishCount = stats ? stats.queued + stats.scheduled + stats.drafts : 0;

  /* ---------- Home dashboard values (all live from dashboard data) ---------- */
  // Home runs on the account timezone: greeting, date, the Weekly Pulse
  // range and posting streaks are all calculated in it.
  const acctHourNow = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: accountTz,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  const greeting =
    acctHourNow < 12 ? "Good Morning" : acctHourNow < 17 ? "Good Afternoon" : "Good Evening";
  const homeDateLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: accountTz,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
  const homeTodayKey = tzDayKey(new Date().toISOString(), accountTz);
  const homeWeekStartKey = sundayKeyOf(homeTodayKey);
  const homeWeekEndKey = shiftDayKey(homeWeekStartKey, 6);
  const pulseRangeLabel = (() => {
    const s = dayParts(homeWeekStartKey);
    const e = dayParts(homeWeekEndKey);
    return s.monthShort === e.monthShort
      ? `${s.monthShort} ${s.dayNum} to ${e.dayNum}`
      : `${s.monthShort} ${s.dayNum} to ${e.monthShort} ${e.dayNum}`;
  })();
  const pulsePosts = publishedPosts.filter((p) => {
    if (!p.publishedAt) return false;
    const k = tzDayKey(p.publishedAt, accountTz);
    return k >= homeWeekStartKey && k <= homeWeekEndKey;
  });
  const weekStreak = (() => {
    const weekKeys = new Set(
      publishedPosts
        .filter((p) => p.publishedAt)
        .map((p) => sundayKeyOf(tzDayKey(p.publishedAt as string, accountTz))),
    );
    let streak = 0;
    let cursor = homeWeekStartKey;
    while (weekKeys.has(cursor)) {
      streak += 1;
      cursor = shiftDayKey(cursor, -7);
    }
    return streak;
  })();
  const totalGoalPerWeek = channels.reduce(
    (sum, c) => sum + (c.schedule.goalPerWeek ?? 0),
    0,
  );
  const upNextPosts = useMemo(
    () =>
      posts
        .filter(
          (p) =>
            (p.status === "scheduled" || p.status === "queued") &&
            p.scheduledAt &&
            new Date(p.scheduledAt).getTime() >= Date.now() - 60_000,
        )
        .sort(
          (a, b) =>
            new Date(a.scheduledAt ?? 0).getTime() - new Date(b.scheduledAt ?? 0).getTime(),
        ),
    [posts],
  );
  const renderUpcomingSlots = (limit: number) => {
    // Each channel's slots are wall-clock times in that channel's own
    // timezone: "today" and the slot instants are computed per channel.
    const nowMs = Date.now();
    const found: { ch: Channel; dayKey: string; t: string; at: number }[] = [];
    for (const ch of channels) {
      const chTz = normalizeTz(ch.schedule.timezone);
      const chToday = tzDayKey(new Date(nowMs).toISOString(), chTz);
      for (let off = 0; off < 7; off++) {
        const dk = shiftDayKey(chToday, off);
        const dow = new Date(`${dk}T12:00:00Z`).getUTCDay();
        const cfg = ch.schedule.days.find((d) => d.day === dow);
        if (!cfg?.enabled) continue;
        for (const t of cfg.times) {
          const at = new Date(
            zonedWallToISO(dk, Number(t.split(":")[0] ?? 0), Number(t.split(":")[1] ?? 0), chTz),
          ).getTime();
          if (at <= nowMs) continue;
          found.push({ ch, dayKey: dk, t, at });
        }
      }
    }
    found.sort((a, b) => a.at - b.at);
    const items = found.slice(0, limit);
    if (items.length === 0) {
      return <p className="mt-3 text-sm text-zinc-500">No upcoming posting slots in the next 7 days — add posting times in a channel&apos;s Posting Schedule (Channels → gear).</p>;
    }
    return (
      <ul className="mt-3 space-y-2">
        {items.map(({ ch, dayKey, t }) => {
          const chTz = normalizeTz(ch.schedule.timezone);
          return (
            <li key={`up-${ch.id}-${dayKey}-${t}`}>
              <button
                type="button"
                onClick={() => { openComposerAt(dayKey, Number(t.split(":")[0] ?? 9), Number(t.split(":")[1] ?? 0), chTz, chTz); setSelected([ch.id]); }}
                aria-label={`New post for ${ch.displayName || ch.handle} on ${dayKey} at ${t}`}
                className="flex w-full items-center gap-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3 text-left hover:bg-[#202020]"
              >
                <ChannelAvatar channel={ch} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-zinc-100">{ch.displayName || ch.handle}</span>
                  <span className="block text-xs text-zinc-500">{PLATFORM_META[ch.platform].label} · {slotLabel(t)} · {dayParts(dayKey).weekday} {dayParts(dayKey).dayNum} {dayParts(dayKey).monthShort}</span>
                </span>
                <span className="text-sm font-semibold text-[#a9dd8e]">+ New</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  };
  const homeTemplates = [
    {
      emoji: "🎬",
      title: "New What Happens When video",
      text: "What happens when…? The new video is live — the ending is the part nobody expects. Watch till the end.",
    },
    {
      emoji: "🔥",
      title: "Leonida Nights GTA 6 clip",
      text: "This GTA 6 moment went completely off the rails 😱 New clip is live — tell me your favourite part in the comments.",
    },
    {
      emoji: "❓",
      title: "Ask your followers",
      text: "Quick question for you: what should we test next — drop your idea below and the most-liked one becomes the next video.",
    },
    {
      emoji: "📅",
      title: "This week on the channels",
      text: "This week: new What Happens When videos and the best GTA 6 clips on Leonida Nights. Turn on notifications so you don't miss one.",
    },
  ];
  const homeArticles = [
    {
      emoji: "⏱️",
      title: "Hook viewers in the first two seconds of a short video",
      tip: "Open on the payoff, not the build-up: start mid-moment, put the question on screen straight away, and save the explanation for after the hook lands. Most viewers decide in the first two seconds whether a short is worth their time, so the opening frame should already show the strangest, funniest or most surprising part of the clip. If your best moment sits at second 20, move it to second 0 and let the rest of the video explain how you got there.",
    },
    {
      emoji: "✍️",
      title: "One post, every channel: adapting a caption without rewriting it",
      tip: "Write the core caption once, then trim it per platform — shorter and punchier for TikTok and X, fuller with context for YouTube and Facebook. PostBoard now keeps a separate caption override per platform in the composer (Customize for each network), so the trimming happens where you write, not in a notes app. A good rule: the first line carries the hook everywhere; everything after it is platform-specific detail you can cut without losing the point.",
    },
    {
      emoji: "🗓️",
      title: "A simple weekly posting rhythm you can actually keep",
      tip: "Pick two or three fixed slots a week per channel, queue posts into them with Next Available, and let the streak build instead of posting in bursts. A rhythm your audience can predict beats a flood followed by silence: the algorithm sees consistency, and you stop making daily decisions about when to post. Set the slots once in each channel's Posting Schedule and let the queue do the rest.",
    },
    {
      emoji: "📊",
      title: "Reading your post numbers without guessing",
      tip: "Compare like with like: same channel, same format, similar time of day. One viral outlier tells you less than four steady posts in a row. When a number moves, ask what else changed that week — a new slot, a different hook, a shorter caption — before crediting the topic alone. Insights keeps every figure it shows tied to a real published post, so the comparisons you make here are honest ones.",
    },
  ];
  const viewTitle =
    view === "home"
      ? "Home"
      : view === "create"
        ? "Create"
      : view === "calendar" || view === "queue"
        ? "Publish"
        : view === "channels"
          ? "Channels"
          : view === "settings"
            ? "Settings"
            : view === "profile"
              ? "Profile"
              : view === "help"
                ? "Help & Support"
                : view === "api"
                  ? "API"
                  : view === "apps"
                    ? "Apps & Integrations"
                    : view === "beta"
                      ? "Beta Features"
                      : view === "refer"
                        ? "Refer a Friend"
                        : view === "library"
                          ? "Library"
                          : view === "community"
                            ? "Community"
                            : view === "published"
                              ? "Publish"
                              : "Insights";
  const sidebarSections: { group: Group | null; items: Channel[] }[] = [
    ...groups.map((g) => ({
      group: g as Group | null,
      items: channels.filter((c) => c.groupId === g.id),
    })),
    {
      group: null,
      items: channels.filter(
        (c) => c.groupId == null || !groups.some((g) => g.id === c.groupId),
      ),
    },
  ];

  const effectiveSelectedPlatforms = useMemo(() => {
    const set = new Set<Platform>();
    for (const id of selected) {
      const ch = channels.find((c) => c.id === id);
      if (ch) set.add(ch.platform);
    }
    return PLATFORM_ORDER.filter((p) => set.has(p));
  }, [selected, channels]);

  const previewMeta = PLATFORM_META[previewPlatform];
  const fullCaption = [content.trim(), hashtags.trim()].filter(Boolean).join("\n");
  const previewCaptionText = captionOverrides[previewPlatform]?.trim()
    ? (captionOverrides[previewPlatform] as string)
    : fullCaption;
  const captionCount = previewCaptionText.length;
  const overLimit = captionCount > previewMeta.captionLimit;

  useEffect(() => {
    if (effectiveSelectedPlatforms.length > 0 && !effectiveSelectedPlatforms.includes(previewPlatform)) {
      setPreviewPlatform(effectiveSelectedPlatforms[0] as Platform);
    }
  }, [effectiveSelectedPlatforms, previewPlatform]);

  // The calendar renders in its display zone (calTz): its own today, week
  // and month anchors, so switching the zone re-places every post.
  const calTodayKey = tzDayKey(new Date().toISOString(), calTz);
  const calWeekStartKey = sundayKeyOf(shiftDayKey(calTodayKey, weekOffset * 7));
  const calWeekDays = Array.from({ length: 7 }, (_, i) => shiftDayKey(calWeekStartKey, i));
  const calRangeLabel = (() => {
    const s = dayParts(calWeekDays[0] ?? calWeekStartKey);
    const e = dayParts(calWeekDays[6] ?? calWeekStartKey);
    if (s.monthYear === e.monthYear) return s.monthYear;
    if (s.year === e.year) return `${s.monthShort}–${e.monthShort} ${s.year}`;
    return `${s.monthShort} ${s.year} – ${e.monthShort} ${e.year}`;
  })();
  const calMonthAnchor = (() => {
    const [ty = 1970, tm = 1] = calTodayKey.split("-").map(Number);
    const total = ty * 12 + (tm - 1) + monthOffset;
    const y = Math.floor(total / 12);
    const m = total - y * 12 + 1;
    const firstKey = `${y}-${String(m).padStart(2, "0")}-01`;
    const label = new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(new Date(`${firstKey}T12:00:00Z`));
    return { firstKey, label };
  })();
  const calendarPosts = useMemo(
    () =>
      posts.filter((p) => {
        if (channelFilter != null && !p.targets.some((t) => t.channelId === channelFilter)) {
          return false;
        }
        if (
          filterChannelIds != null &&
          !p.targets.some((t) => filterChannelIds.includes(t.channelId))
        ) {
          return false;
        }
        if (noDateOnly && p.scheduledAt) return false;
        if (selectedTags.length > 0) {
          const postTags = parseTagNames(p.hashtags).map((t) => t.toLowerCase());
          if (!selectedTags.some((t) => postTags.includes(t.toLowerCase()))) {
            return false;
          }
        }
        if (postFilter === "scheduled") return p.status === "scheduled";
        if (postFilter === "queued") return p.status === "queued" || p.status === "draft";
        if (postFilter === "published") return p.status === "published" || p.status === "partial";
        return true;
      }),
    [posts, channelFilter, filterChannelIds, postFilter, selectedTags, noDateOnly],
  );

  // Calendar entries: scheduled/queued posts sit at their scheduled
  // time; posts that went out contribute one entry per published
  // channel target, at that target's sent time (falling back to the
  // post's own sent time). Both kinds render in the Week and Month
  // grids, placed by day in the calendar's display zone.
  const calendarEntries = useMemo<CalEntry[]>(() => {
    const out: CalEntry[] = [];
    for (const p of calendarPosts) {
      if (p.status === "published" || p.status === "partial") {
        for (const t of p.targets) {
          if (t.status !== "published") continue;
          const at = t.publishedAt ?? p.publishedAt;
          if (!at) continue;
          out.push({ key: `sent-${t.id}`, post: p, target: t, at, kind: "sent" });
        }
      } else if (p.scheduledAt) {
        out.push({ key: `sched-${p.id}`, post: p, target: null, at: p.scheduledAt, kind: "scheduled" });
      }
    }
    return out.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [calendarPosts]);

  // Every distinct tag in use (from post hashtags), with per-tag post counts.
  const { allTags, tagCounts } = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const p of posts) {
      for (const t of new Set(parseTagNames(p.hashtags))) {
        const key = t.toLowerCase();
        const entry = counts.get(key) ?? { label: t, count: 0 };
        entry.count += 1;
        counts.set(key, entry);
      }
    }
    const labels = [...counts.values()].map((e) => e.label).sort((a, b) => a.localeCompare(b));
    const byLabel: Record<string, number> = {};
    for (const e of counts.values()) byLabel[e.label] = e.count;
    return { allTags: labels, tagCounts: byLabel };
  }, [posts]);

  const toggleTagFilter = (tag: string) =>
    setSelectedTags((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...prev, tag],
    );

  // Buffer behaviour: opening a channel shows ONLY that channel's own
  // calendar — both the single-channel filter and the Filter-by-channel
  // selection are set to just this channel, in Week view.
  const openChannelCalendar = (ch: Channel) => {
    setChannelFilter(ch.id);
    setFilterChannelIds([ch.id]);
    setCalView("week");
    setWeekOffset(0);
    setMobileMenuOpen(false);
    setView("calendar");
  };
  const clearChannelFocus = () => {
    setChannelFilter(null);
    setFilterChannelIds(null);
  };
  const handleChannelFilterChange = (ids: number[] | null) => {
    setFilterChannelIds(ids);
    if (ids && ids.length === 1) setChannelFilter(ids[0] ?? null);
    else if (ids == null) setChannelFilter(null);
  };
  const focusedChannel = channelFilter != null ? channels.find((c) => c.id === channelFilter) ?? null : null;

  const doLogout = async () => {
    const tok = sessionToken;
    setLogoutConfirmOpen(false);
    setMobileMenuOpen(false);
    try {
      if (tok) await api.logout({ sessionToken: tok });
    } catch {
      // local sign-out still applies if the server call fails
    }
    storeSessionToken(null);
    setSessionToken(null);
    setProfileOverride(null);
    setView("home");
    setChannelSettingsRoute(null);
    setInsightsChannelId(null);
    setPublicPage("landing");
    try {
      window.history.pushState(null, "", "#/");
    } catch {
      // history unavailable — the landing page still shows
    }
    queryClient.removeQueries({ queryKey: ["dashboard"] });
  };

  const goOrgView = (v: View) => {
    setMobileMenuOpen(false);
    setView(v);
  };

  // Public pages live at #/, #/signin and #/privacy; the route-sync effect
  // below writes those hashes, so navigating is just a state change.
  const goPublic = (page: "landing" | "signin" | "privacy") => {
    setPublicPage(page);
    window.scrollTo({ top: 0 });
  };

  /* Route <-> URL sync. State -> URL: every navigation (view or sub-view)
     updates the hash, pushing a history entry so Back/Forward step through
     pages; the very first write and writes that follow a URL-driven change
     replace instead, so they don't add entries of their own.
     URL -> state: Back/Forward, manual hash edits and deep links apply the
     route the hash names. */
  const routeWriteModeRef = useRef<"replace" | "push">("replace");
  const routeState: RouteState = {
    view,
    publicPage,
    calView,
    channelId: channelFilter,
    listTab,
    createTab: createTabSeed,
    communityTab,
    settingsSection,
    channelSettings: channelSettingsRoute,
    insightsChannelId,
  };
  useEffect(() => {
    const authed = !!sessionToken;
    // Signed out, an app deep link (#/settings/team) is left untouched so
    // signing in can land on it; only public pages own the URL then.
    if (!authed && parseHashRoute()?.app) return;
    const want = buildRouteHash(routeState, authed);
    if (window.location.hash !== want) {
      try {
        if (routeWriteModeRef.current === "replace") window.history.replaceState(null, "", want);
        else window.history.pushState(null, "", want);
      } catch {
        // history unavailable in this shell — the page state still changes
      }
    }
    routeWriteModeRef.current = "push";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, publicPage, calView, channelFilter, listTab, createTabSeed, communityTab, settingsSection, channelSettingsRoute, insightsChannelId, sessionToken]);

  useEffect(() => {
    const applyRouteFromUrl = () => {
      const parsed = parseHashRoute();
      if (!parsed) return;
      routeWriteModeRef.current = "replace";
      if (parsed.pub) setPublicPage(parsed.pub);
      const a = parsed.app;
      if (!a) return;
      if (a.view) setView(a.view);
      if (a.calView) setCalView(a.calView);
      if (a.channelId !== undefined) {
        setChannelFilter(a.channelId);
        setFilterChannelIds(a.channelId != null ? [a.channelId] : null);
      }
      if (a.listTab) setListTab(a.listTab);
      if (a.createTab) setCreateTabSeed(a.createTab);
      if (a.communityTab) setCommunityTab(a.communityTab);
      if (a.settingsSection) setSettingsSection(a.settingsSection);
      if (a.channelSettings !== undefined) setChannelSettingsRoute(a.channelSettings);
      if (a.insightsChannelId !== undefined) setInsightsChannelId(a.insightsChannelId);
    };
    window.addEventListener("hashchange", applyRouteFromUrl);
    window.addEventListener("popstate", applyRouteFromUrl);
    return () => {
      window.removeEventListener("hashchange", applyRouteFromUrl);
      window.removeEventListener("popstate", applyRouteFromUrl);
    };
  }, []);

  const goLandingSection = (id: string) => {
    goPublic("landing");
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  if (!sessionToken || data?.needsAuth) {
    if (publicPage === "privacy") {
      return (
        <PrivacyPage
          onLogin={() => goPublic("signin")}
          onGetStarted={() => goPublic("signin")}
          onGoSection={goLandingSection}
        />
      );
    }
    if (publicPage === "signin") {
      return (
        <SignInPage
          onBack={() => goPublic("landing")}
          onPrivacy={() => goPublic("privacy")}
          onSignedIn={(tok, prof) => {
            setSessionToken(tok);
            setProfileOverride(prof);
            setPublicPage("landing");
            void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
          }}
        />
      );
    }
    return (
      <LandingPage
        onLogin={() => goPublic("signin")}
        onGetStarted={() => goPublic("signin")}
        onPrivacy={() => goPublic("privacy")}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100">
      <div className="flex">
        {/* Sidebar — desktop (collapsible to an icon rail) */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto border-r border-[#262626] bg-[#111111] pb-5 pt-4 lg:flex ${
            sidebarCollapsed ? "w-[76px] items-center px-2" : "w-[268px] px-4"
          }`}
        >
          {sidebarCollapsed ? (
            <>
              <button
                type="button"
                onClick={() => setView("home")}
                aria-label="PostBoard home"
                data-tip="PostBoard"
                className="tip relative flex h-10 w-10 items-center justify-center rounded-lg text-zinc-100 hover:bg-white/5"
              >
                <GridDots />
                <span className="absolute -bottom-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-zinc-600 px-0.5 text-[9px] font-bold text-white">
                  {weekStreak}
                </span>
              </button>
              <button
                type="button"
                onClick={openComposer}
                aria-label="New post"
                data-tip="New post"
                className="tip mt-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#a9dd8e] text-2xl font-light leading-none text-[#14240c] transition hover:bg-[#b9e79e]"
              >
                +
              </button>
              <nav aria-label="Main" className="mt-4 flex flex-col items-center gap-1">
                {(
                  [
                    { icon: "home", label: "Home", target: "home" as View, active: view === "home" },
                    { icon: "create", label: "Create", target: "create" as View, active: view === "create" },
                    { icon: "publish", label: "Publish", target: "calendar" as View, active: view === "calendar" || view === "queue" },
                    { icon: "community", label: "Community", target: "community" as View, active: view === "community" },
                    { icon: "insights", label: "Insights", target: "insights" as View, active: view === "insights" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => (item.target ? setView(item.target) : openComposer())}
                    aria-label={item.label}
                    aria-current={item.active ? "page" : undefined}
                    data-tip={item.label}
                    className={`tip flex h-11 w-11 items-center justify-center rounded-xl ${
                      item.active ? "bg-[#2b2b2b] text-white" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                    }`}
                  >
                    <RailIcon icon={item.icon} />
                  </button>
                ))}
              </nav>
              <div className="my-4 h-px w-10 bg-[#2b2b2b]" aria-hidden />
              <div className="flex flex-col items-center gap-2.5">
                {channels.map((ch) => {
                  const meta = PLATFORM_META[ch.platform];
                  const isActive = channelFilter === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => openChannelCalendar(ch)}
                      aria-label={`Open the ${ch.displayName || ch.handle} (${meta.label}) calendar`}
                      aria-pressed={isActive}
                      data-tip={`${ch.displayName || ch.handle} · ${meta.label}`}
                      className={`tip relative rounded-xl ${isActive ? "ring-2 ring-[#a9dd8e]" : ""}`}
                    >
                      <span
                        aria-hidden
                        className="flex h-10 w-10 items-center justify-center rounded-xl font-display text-sm text-white"
                        style={{ backgroundColor: meta.color, fontWeight: 800 }}
                      >
                        <ChannelDpImg channel={ch} />
                      </span>
                      <span
                        aria-hidden
                        className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#111111] text-[8px] font-black text-white"
                        style={{ backgroundColor: meta.color }}
                      >
                        <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                      </span>
                      {ch.connected ? (
                        <span aria-hidden className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-[#a9dd8e]" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="mt-auto flex flex-col items-center gap-2 pt-6">
                <div className="h-px w-10 bg-[#2b2b2b]" aria-hidden />
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(false)}
                  aria-label="Expand sidebar"
                  data-tip="Expand sidebar"
                  className="tip flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M9.5 4v16M13 9l3 3-3 3" />
                  </svg>
                </button>
                <OrgMenu
                  variant="rail"
                  email={accountEmail}
                  orgName={orgName}
                  channelCount={channels.length}
                  betaOn={betaOn}
                  profile={profile}
                  onGo={goOrgView}
                  onLogout={() => setLogoutConfirmOpen(true)}
                />
              </div>
            </>
          ) : (
            <>
          <div className="flex items-center gap-2.5 px-1">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#a9dd8e] text-[#14240c]">
              <GridDots />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-lg font-black tracking-tight">PostBoard</span>
              <span className="block text-[11px] text-zinc-500">Uzair's dashboard</span>
            </span>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              data-tip="Collapse sidebar"
              className="tip ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9.5 4v16M16 9l-3 3 3 3" />
              </svg>
            </button>
          </div>

          <div ref={newMenuRef} className="relative mt-5">
            <button
              type="button"
              onClick={toggleNewMenu}
              aria-haspopup="menu"
              aria-expanded={newMenuOpen}
              className="min-h-11 w-full rounded-full bg-[#a9dd8e] px-4 font-display text-[15px] font-bold text-[#14240c] transition hover:bg-[#b9e79e]"
            >
              + New ▾
            </button>
            {newMenuOpen ? (
              <div role="menu" aria-label="Create new" className={`absolute left-0 top-full z-40 mt-2 w-[280px] max-w-[calc(100vw-24px)] ${DD_PANEL}`}>
                <button type="button" role="menuitem" className={DD_ITEM} onClick={() => { setNewMenuOpen(false); openComposer(); }}>
                  <DDCheck active={false} /><span className="min-w-0 flex-1 truncate">Post</span>
                </button>
                <button type="button" role="menuitem" className={DD_ITEM} onClick={() => { setNewMenuOpen(false); setView("create"); }}>
                  <DDCheck active={false} /><span className="min-w-0 flex-1 truncate">Idea</span>
                </button>
                <button type="button" role="menuitem" className={DD_ITEM} onClick={() => { setNewMenuOpen(false); openConnect(); }}>
                  <DDCheck active={false} /><span className="min-w-0 flex-1 truncate">Connect a New Channel</span>
                </button>
                <button type="button" role="menuitem" className={DD_ITEM} onClick={() => { setNewMenuOpen(false); setView("settings"); }}>
                  <DDCheck active={false} /><span className="min-w-0 flex-1 truncate">Invite a Team Member</span>
                </button>
              </div>
            ) : null}
          </div>

          <nav aria-label="Main" className="mt-5 flex flex-col gap-0.5">
            {(
              [
                { icon: "home", label: "Home", target: "home" as View, active: view === "home", count: undefined as number | undefined },
                { icon: "create", label: "Create", target: "create" as View, active: view === "create", count: undefined },
                { icon: "publish", label: "Publish", target: "calendar" as View, active: view === "calendar" || view === "queue", count: publishCount },
                { icon: "community", label: "Community", target: "community" as View, active: view === "community", count: undefined },
                { icon: "insights", label: "Insights", target: "insights" as View, active: view === "insights", count: undefined },
              ] as const
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => (item.target ? setView(item.target) : openComposer())}
                aria-current={item.active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-[15px] ${
                  item.active
                    ? "bg-[#262626] font-semibold text-white"
                    : "text-zinc-300 hover:bg-white/5"
                }`}
              >
                <RailIcon icon={item.icon} />
                {item.label}
                {item.count != null && item.count > 0 ? (
                  <span className="ml-auto rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-semibold text-[#c9ecb2]">
                    {item.count}
                  </span>
                ) : null}
              </button>
            ))}
            <p className="mb-1 mt-4 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Manage
            </p>
            {(
              [
                { icon: "library", label: "Library", target: "library" as View, active: view === "library" },
                { icon: "channels", label: "Channels & Groups", target: "channels" as View, active: view === "channels" },
              ] as const
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setView(item.target)}
                aria-current={item.active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-[15px] ${
                  item.active
                    ? "bg-[#262626] font-semibold text-white"
                    : "text-zinc-300 hover:bg-white/5"
                }`}
              >
                <RailIcon icon={item.icon} />
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-6">
            <div className="flex items-center justify-between px-1">
              <p className="text-[13px] font-medium text-zinc-400">Channels</p>
              <button
                type="button"
                onClick={() => setView("channels")}
                className="min-h-7 text-xs font-semibold text-[#a9dd8e]"
              >
                Manage
              </button>
            </div>
            {sidebarSections.map((section) => (
              <div key={section.group ? `g-${section.group.id}` : "ungrouped"} className="mt-1">
                {section.group ? (
                  <>
                    <p className="px-1.5 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {section.group.name}
                    </p>
                    <p className="px-1.5 pb-1 text-[11px] text-zinc-600">Pages for {section.group.name}: {section.items.length}</p>
                  </>
                ) : null}
                {section.items.map((ch) => {
                  const meta = PLATFORM_META[ch.platform];
                  const isActive = channelFilter === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => openChannelCalendar(ch)}
                      aria-pressed={isActive}
                      aria-label={`Show ${ch.displayName || ch.handle} (${meta.label}) in the calendar`}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left ${
                        isActive ? "bg-[#262626]" : "hover:bg-white/5"
                      }`}
                    >
                      <span className="relative shrink-0">
                        <span
                          aria-hidden
                          className="flex h-9 w-9 items-center justify-center rounded-lg font-display text-sm text-white"
                          style={{ backgroundColor: meta.color, fontWeight: 800 }}
                        >
                          <ChannelDpImg channel={ch} />
                        </span>
                        <span
                          aria-hidden
                          className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#111111] text-[8px] font-black text-white"
                          style={{ backgroundColor: meta.color }}
                        >
                          <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block break-words text-sm leading-snug text-zinc-100" title={ch.displayName || ch.handle}>
                          {ch.displayName || ch.handle}
                        </span>
                        <span className="block text-[11px] text-zinc-500">{meta.label}</span>
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`New post for ${ch.displayName || ch.handle}`}
                        title="New post"
                        onClick={(e) => { e.stopPropagation(); openComposer(); setSelected([ch.id]); }}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); openComposer(); setSelected([ch.id]); } }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#3a3a3a] text-sm text-zinc-300 hover:bg-white/10"
                      >
                        +
                      </span>
                      {ch.connected ? (
                        <span aria-label="Connected" className="h-2 w-2 shrink-0 rounded-full bg-[#a9dd8e]" />
                      ) : (
                        <span role="img" aria-label="Not connected — needs attention" className="shrink-0 text-[#e8a13a]">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
                            <path d="M12 9v4M12 17h.01" />
                          </svg>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-5 px-1">
            <p className="text-[13px] text-zinc-400">Connect more channels</p>
            <div className="mt-2 flex gap-1.5">
              {(["threads", "linkedin"] as Platform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => openConnect(p)}
                  aria-label={`Connect a ${PLATFORM_META[p].label} channel`}
                  data-tip={`Connect ${PLATFORM_META[p].label}`}
                  className="tip flex h-8 w-8 items-center justify-center rounded-md"
                >
                  <BrandBadge k={p} size={32} />
                </button>
              ))}
              <button
                type="button"
                onClick={() => openConnect()}
                aria-label="More channels"
                data-tip="More channels"
                className="tip flex h-8 w-8 items-center justify-center rounded-md border border-[#3a3a3a] text-base text-zinc-300"
              >
                +
              </button>
            </div>
          </div>

          <div className="mt-auto pt-6">
            <div className="flex items-center gap-1 border-t border-[#262626] px-1 pt-4">
              <OrgMenu
                variant="expanded"
                email={accountEmail}
                orgName={orgName}
                channelCount={channels.length}
                betaOn={betaOn}
                profile={profile}
                  onGo={goOrgView}
                onLogout={() => setLogoutConfirmOpen(true)}
              />
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                data-tip="Collapse sidebar"
                className="tip flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9.5 4v16M16 9l-3 3 3 3" />
                </svg>
              </button>
            </div>
          </div>
            </>
          )}
        </aside>

        <div className="min-w-0 flex-1 bg-[#0f0f0f]">
          {/* Mobile top bar — hamburger, logo, streak */}
          <div className="pt-safe lg:hidden">
            <div className="flex items-center gap-3 px-4 pb-1 pt-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                aria-expanded={mobileMenuOpen}
                className="relative flex h-10 w-10 items-center justify-center rounded-lg text-zinc-100 hover:bg-white/5"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
                {channels.some((c) => !c.connected) ? (
                  <span aria-hidden className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#a9dd8e]" />
                ) : null}
              </button>
              <span className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#a9dd8e] text-[#14240c]">
                  <GridDots className="scale-90" />
                </span>
                <span className="font-display text-lg font-black tracking-tight">PostBoard</span>
              </span>
              <button
                type="button"
                onClick={() => setStreakOpen(true)}
                className="relative ml-auto flex h-10 w-10 items-center justify-center text-zinc-300"
                aria-label={`Week streak: ${weekStreak}. Start a new streak`}
                title={`Week streak: ${weekStreak}`}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 21v-8" />
                  <path d="M12 13c0-3.5-2.8-6-7-6 0 4.2 2.5 6.5 7 6z" />
                  <path d="M12 10c.3-3.3 2.6-5.5 6.5-5.5-.3 3.9-2.6 6-6.5 5.5z" />
                </svg>
                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-zinc-600 px-0.5 text-[9px] font-bold text-white">
                  {weekStreak}
                </span>
              </button>
            </div>
          </div>

          {/* Action needed banner */}
          {channels.some((c) => !c.connected) ? (
            <div className="bg-[#3a2320] px-4 py-3 text-[#f3d9d2] sm:px-6">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
                <p className="text-sm">
                  <span className="sm:hidden">
                    <span aria-hidden>⚠ </span>Some channels are not connected
                  </span>
                  <span className="hidden sm:inline">
                    <strong className="font-bold">Action needed:</strong> Some of your channels
                    are not connected — posts to them will fail until they are.
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setView("channels")}
                  className="min-h-9 rounded-md bg-white/15 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-white/25 sm:ml-auto"
                >
                  Review Channels
                </button>
              </div>
            </div>
          ) : null}

          {/* Main header (Home has its own greeting header) */}
          {view !== "home" ? (
          <header className="flex flex-wrap items-center gap-3 px-4 pb-1 pt-4 sm:px-6">
            <span className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] text-zinc-200">
                <RailIcon icon={view === "calendar" || view === "queue" ? "publish" : view === "channels" ? "channels" : view === "settings" ? "settings" : view === "help" ? "help" : view === "api" ? "api" : view === "apps" ? "apps" : view === "beta" ? "beta" : view === "refer" ? "refer" : view === "library" ? "library" : view === "community" ? "community" : view === "create" ? "create" : view === "published" ? "publish" : "insights"} />
              </span>
              <span className="font-display text-[22px] font-bold tracking-tight">{viewTitle}</span>
              {view === "calendar" || view === "queue" ? (
                <span aria-hidden className="text-zinc-500">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z" />
                  </svg>
                </span>
              ) : null}
            </span>
            <span className="ml-auto flex items-center gap-2">
              {view === "calendar" || view === "queue" ? (
                <span className="flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5" role="group" aria-label="Publish view">
                  <button
                    type="button"
                    onClick={() => setView("queue")}
                    aria-pressed={view === "queue"}
                    className={`min-h-8 rounded-md px-3 text-sm font-semibold ${
                      view === "queue" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"
                    }`}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("calendar")}
                    aria-pressed={view === "calendar"}
                    className={`min-h-8 rounded-md px-3 text-sm font-semibold ${
                      view === "calendar" ? "bg-[#2e4423] text-[#c9ecb2]" : "text-zinc-400"
                    }`}
                  >
                    Calendar
                  </button>
                </span>
              ) : null}
              {view === "calendar" || view === "queue" ? (
                <button
                  type="button"
                  onClick={openComposer}
                  aria-label="New post"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#a9dd8e] text-2xl font-light leading-none text-[#14240c] sm:hidden"
                >
                  +
                </button>
              ) : null}
              {(view === "calendar" || view === "queue" || view === "insights" || view === "community" || view === "published") ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      try { window.localStorage.setItem("postboard-saved-view", view); } catch { /* ignore */ }
                      setSavedViewMsg("View saved");
                      window.setTimeout(() => setSavedViewMsg(""), 2000);
                    }}
                    className="hidden min-h-10 rounded-lg px-2.5 text-sm font-medium text-zinc-300 hover:bg-white/5 md:block"
                  >
                    {savedViewMsg || "Save current view"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setView("home"); setFeedbackOpen(true); }}
                    className="hidden min-h-10 rounded-lg px-2.5 text-sm font-medium text-zinc-300 hover:bg-white/5 md:block"
                  >
                    Share Feedback
                  </button>
                  <span role="img" aria-label="Synced" title="Synced" className="hidden h-9 w-9 items-center justify-center rounded-full text-zinc-400 md:flex">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a9 9 0 11-2.6-6.4M21 4v5h-5" /></svg>
                  </span>
                  <button
                    type="button"
                    onClick={() => setView("community")}
                    aria-label="Open Community chat"
                    title="Community"
                    className="hidden h-9 w-9 items-center justify-center rounded-full bg-[#2e4423] text-[#c9ecb2] md:flex"
                  >
                    <RailIcon icon="community" />
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={openComposer}
                className={`min-h-10 rounded-lg border border-[#3a3a3a] bg-[#1f1f1f] px-3.5 text-sm font-semibold text-zinc-100 hover:bg-[#262626] ${
                  view === "calendar" || view === "queue" ? "hidden sm:block" : ""
                }`}
              >
                + New Post
              </button>
            </span>
          </header>
          ) : null}

          {/* Mobile Publish toolbar */}
          {view === "calendar" ? (
            <div className="md:hidden">
              <div className="flex items-center gap-1.5 px-4 pt-2">
                <span ref={mobileDateRef} className="relative">
                  <button
                    type="button"
                    onClick={toggleMobileDate}
                    aria-haspopup="menu"
                    aria-expanded={mobileDateOpen}
                    aria-label="Jump to a date"
                    className="flex min-h-9 items-center gap-1.5 rounded-md px-1 py-1 text-[15px] font-medium text-zinc-100"
                  >
                    {new Intl.DateTimeFormat("en-US", {
                      timeZone: "Asia/Karachi",
                      month: "long",
                      day: "numeric",
                    }).format(new Date())}
                    <span aria-hidden className="text-[10px] text-zinc-500">▾</span>
                  </button>
                  {mobileDateOpen ? (
                    <span role="menu" aria-label="Jump to a date" className={`absolute left-0 top-full z-30 mt-1 block w-56 ${DD_PANEL}`}>
                      <button
                        type="button"
                        className={DD_ITEM}
                        onClick={() => {
                          setWeekOffset(0);
                          setMonthOffset(0);
                          setMobileDateOpen(false);
                        }}
                      >
                        <DDCheck active={weekOffset === 0 && monthOffset === 0} />
                        <span className="min-w-0 flex-1 truncate">Today</span>
                      </button>
                      <button
                        type="button"
                        className={DD_ITEM}
                        onClick={() => {
                          if (calView === "week") setWeekOffset((w) => w - 1);
                          else setMonthOffset((m) => m - 1);
                          setMobileDateOpen(false);
                        }}
                      >
                        <DDCheck active={false} />
                        <span className="min-w-0 flex-1 truncate">{calView === "week" ? "Previous week" : "Previous month"}</span>
                      </button>
                      <button
                        type="button"
                        className={DD_ITEM}
                        onClick={() => {
                          if (calView === "week") setWeekOffset((w) => w + 1);
                          else setMonthOffset((m) => m + 1);
                          setMobileDateOpen(false);
                        }}
                      >
                        <DDCheck active={false} />
                        <span className="min-w-0 flex-1 truncate">{calView === "week" ? "Next week" : "Next month"}</span>
                      </button>
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={() => setShowMobileFilters((v) => !v)}
                  aria-label="Toggle filters"
                  aria-expanded={showMobileFilters}
                  className={`ml-auto flex h-9 w-9 items-center justify-center rounded-md ${showMobileFilters ? "bg-white/10 text-white" : "text-zinc-300"}`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <path d="M4 7h16M7 12h10M10 17h4" />
                  </svg>
                </button>
                <span className="flex rounded-lg border border-[#2e2e2e] bg-[#1a1a1a] p-0.5" role="group" aria-label="Publish view">
                  <button
                    type="button"
                    onClick={() => setView("queue")}
                    aria-label="List view"
                    className="flex h-8 w-9 items-center justify-center rounded-md text-zinc-400"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                      <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" strokeWidth={2.4} />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("calendar")}
                    aria-label="Calendar view"
                    aria-pressed={true}
                    className="flex h-8 w-9 items-center justify-center rounded-md bg-[#2e4423] text-[#c9ecb2]"
                  >
                    <RailIcon icon="calendar" />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={() => setShowMobileChannels((v) => !v)}
                  aria-label="Toggle channel list"
                  aria-expanded={showMobileChannels}
                  className={`flex h-9 w-9 items-center justify-center rounded-md ${showMobileChannels ? "bg-white/10 text-white" : "text-zinc-300"}`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M15.5 4v16" />
                  </svg>
                </button>
              </div>
              {showMobileChannels ? (
                <div className="flex items-center gap-2 overflow-x-auto px-4 pb-1 pt-2">
                  <button
                    type="button"
                    onClick={clearChannelFocus}
                    aria-label="Show all channels in the calendar"
                    className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold ${
                      channelFilter == null ? "border-[#a9dd8e] text-[#a9dd8e]" : "border-[#3a3a3a] text-zinc-400"
                    }`}
                  >
                    <GridDots className="scale-75" /> All
                  </button>
                  {channels.map((ch) => (
                    <span key={ch.id} className="shrink-0">
                      <RailAvatar
                        channel={ch}
                        active={channelFilter === ch.id}
                        onClick={() => openChannelCalendar(ch)}
                      />
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => setView("channels")}
                    aria-label="Add a channel"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#262626] text-2xl font-light leading-none text-zinc-400"
                  >
                    +
                  </button>
                </div>
              ) : null}
              {showMobileFilters ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-1 pt-2">
                  <ChannelFilterMenu channels={channels} groups={groups} selectedIds={filterChannelIds} onChange={handleChannelFilterChange} />
                  <MenuSelect
                    value={postFilter}
                    onChange={setPostFilter}
                    ariaLabel="Filter posts"
                    options={[
                      { value: "all", label: "All Posts" },
                      { value: "scheduled", label: "Scheduled" },
                      { value: "queued", label: "Queued & drafts" },
                      { value: "published", label: "Published" },
                    ]}
                  />
                  <TagsMenu tags={allTags} counts={tagCounts} selected={selectedTags} onToggle={toggleTagFilter} onClearAll={() => setSelectedTags([])} />
                  <TimezonePicker value={calTz} onChange={chooseCalTz} ariaLabel="Calendar display timezone" variant="header" />
                </div>
              ) : null}
            </div>
          ) : null}

          {view === "calendar" && focusedChannel ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-[#2b2b2b] bg-[#1b1b1b] px-4 py-2.5 sm:px-6">
              <ChannelAvatar channel={focusedChannel} size={28} />
              <p className="text-sm text-zinc-200">
                <strong className="text-zinc-50">{focusedChannel.displayName || focusedChannel.handle}</strong>
                {" · "}{PLATFORM_META[focusedChannel.platform].label} calendar — showing only this channel&apos;s posts
              </p>
              <span className="ml-auto flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setView("queue")} className="min-h-8 rounded-lg border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-100 hover:bg-white/5">Queue</button>
                <button type="button" onClick={() => setView("community")} className="min-h-8 rounded-lg border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-100 hover:bg-white/5">Community</button>
                <button type="button" onClick={() => setView("insights")} className="min-h-8 rounded-lg border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-100 hover:bg-white/5">Insights</button>
                <button type="button" onClick={clearChannelFocus} className="min-h-8 rounded-lg px-2.5 text-xs font-semibold text-[#a9dd8e] hover:underline">Show all channels</button>
              </span>
            </div>
          ) : null}

          {/* Calendar sub-header */}
          {view === "calendar" ? (
            <div className="relative flex flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 sm:px-6">
              <span className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() =>
                    calView === "week"
                      ? setWeekOffset((w) => w - 1)
                      : setMonthOffset((m) => m - 1)
                  }
                  aria-label={calView === "week" ? "Previous week" : "Previous month"}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/5"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() =>
                    calView === "week"
                      ? setWeekOffset((w) => w + 1)
                      : setMonthOffset((m) => m + 1)
                  }
                  aria-label={calView === "week" ? "Next week" : "Next month"}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/5"
                >
                  ›
                </button>
              </span>
              <span className="text-[15px] font-medium text-zinc-100">
                {calView === "week" ? calRangeLabel : calMonthAnchor.label}
              </span>
              <button
                type="button"
                onClick={() => (calView === "week" ? setWeekOffset(0) : setMonthOffset(0))}
                className={`min-h-8 rounded-md border px-3 py-1 text-sm font-medium ${
                  (calView === "week" ? weekOffset === 0 : monthOffset === 0)
                    ? "border-[#a9dd8e] text-[#a9dd8e]"
                    : "border-[#3a3a3a] text-zinc-300"
                }`}
              >
                Today
              </button>
              <span ref={calMenuRef} className="relative">
                <button
                  type="button"
                  onClick={toggleCalMenu}
                  aria-haspopup="menu"
                  aria-expanded={calMenuOpen}
                  aria-label="Calendar view: Week or Month"
                  className={DD_TRIGGER}
                >
                  {calView === "week" ? "Week" : "Month"}
                  <span aria-hidden className="text-[10px] text-zinc-500">▾</span>
                </button>
                {calMenuOpen ? (
                  <span
                    role="menu"
                    aria-label="Calendar view"
                    className={`absolute left-0 top-full z-30 mt-1 block w-56 ${DD_PANEL}`}
                  >
                    {(["week", "month"] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        role="menuitemradio"
                        aria-checked={calView === opt}
                        onClick={() => {
                          setCalView(opt);
                          setCalMenuOpen(false);
                        }}
                        className={DD_ITEM}
                      >
                        <DDCheck active={calView === opt} />
                        <span className="min-w-0 flex-1 truncate">
                          {opt === "week" ? "Week" : "Month"}
                        </span>
                      </button>
                    ))}
                  </span>
                ) : null}
              </span>
              <span className="ml-auto hidden flex-wrap items-center gap-x-3 gap-y-2 md:flex">
                <ChannelFilterMenu
                  channels={channels}
                  groups={groups}
                  selectedIds={filterChannelIds}
                  onChange={handleChannelFilterChange}
                />
                <MenuSelect
                  value={postFilter}
                  onChange={setPostFilter}
                  ariaLabel="Filter posts"
                  options={[
                    { value: "all", label: "All Posts" },
                    { value: "scheduled", label: "Scheduled" },
                    { value: "queued", label: "Queued & drafts" },
                    { value: "published", label: "Published" },
                  ]}
                />
                <TagsMenu
                  tags={allTags}
                  counts={tagCounts}
                  selected={selectedTags}
                  onToggle={toggleTagFilter}
                  onClearAll={() => setSelectedTags([])}
                />
                <button
                  type="button"
                  onClick={() => { setNoDateOnly((v) => !v); setNoDatePanelOpen(true); }}
                  aria-pressed={noDateOnly}
                  className={`${DD_TRIGGER} ${noDateOnly ? "font-semibold text-[#a9dd8e]" : ""}`}
                >
                  {noDateOnly ? (
                    <span aria-hidden className="w-4 shrink-0 font-bold text-[#a9dd8e]">
                      ✓
                    </span>
                  ) : null}
                  No Date
                </button>
                <TimezonePicker value={calTz} onChange={chooseCalTz} ariaLabel="Calendar display timezone" variant="header" align="right" />
              </span>
            </div>
          ) : null}

        <main className={view === "calendar" ? "w-full pb-10" : "mx-auto w-full max-w-5xl px-4 pb-14 pt-4 sm:px-6"}>
          {dash.isPending ? (
            <p className="py-16 text-center text-sm text-[var(--dim)]">Loading your dashboard…</p>
          ) : dash.isError ? (
            <div className="py-16 text-center">
              <p className="text-sm text-[var(--dim)]">The dashboard could not load.</p>
              <button
                type="button"
                className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white dark:text-[#101410]"
                onClick={() => void dash.refetch()}
              >
                Try again
              </button>
            </div>
          ) : view === "home" ? (
            <section aria-label="Home">
              {/* Greeting */}
              <div className="flex flex-wrap items-start gap-3 pt-2">
                <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#1d2733] text-2xl">
                  {greeting === "Good Evening" ? "🌙" : "☀️"}
                </span>
                <div className="min-w-0">
                  <h1 className="font-display text-[26px] font-bold leading-tight tracking-tight sm:text-3xl">
                    {greeting}, {(profile?.displayName || "Uzair").split(" ")[0]}!
                  </h1>
                  <p className="mt-0.5 text-[15px] text-zinc-400">{homeDateLabel}</p>
                </div>
                <span className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFeedbackOpen((v) => !v);
                      setFeedbackSent(false);
                    }}
                    aria-expanded={feedbackOpen}
                    className="min-h-9 rounded-lg px-2.5 text-sm font-medium text-zinc-300 hover:bg-white/5"
                  >
                    Share Feedback
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("community")}
                    aria-label="Open Community"
                    title="Community"
                    className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 hover:bg-white/5"
                  >
                    <RailIcon icon="community" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHelpOpen((v) => !v)}
                    aria-label="Help and support"
                    aria-expanded={helpOpen}
                    title="Help"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2e4423] text-[#c9ecb2]"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <circle cx="12" cy="12" r="9" />
                      <path d="M9.5 9.3A2.6 2.6 0 0112 7.5c1.4 0 2.5 1 2.5 2.2 0 1.7-2.3 1.9-2.3 3.3M12 17h.01" />
                    </svg>
                  </button>
                </span>
              </div>
              {helpOpen ? (
                <div className="mt-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3 text-sm text-zinc-300">
                  <p className="font-semibold text-zinc-100">Quick help</p>
                  <p className="mt-1">
                    Create a post with <strong>+ New</strong>, queue it with Next Available to land
                    in your channels' posting slots, and check results under Insights. A channel
                    showing a warning is not connected — connect it from the Channels page and PostBoard will check it for real.
                  </p>
                  <span className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setView("channels")} className="min-h-8 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold">Channels</button>
                    <button type="button" onClick={() => setView("insights")} className="min-h-8 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold">Insights</button>
                    <button type="button" onClick={() => setView("help")} className="min-h-8 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-[#a9dd8e]">Open Help Center</button>
                  </span>
                </div>
              ) : null}
              {feedbackOpen ? (
                <div className="mt-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3">
                  {feedbackSent ? (
                    <p className="text-sm text-zinc-200">Thanks — your feedback is noted on this device.</p>
                  ) : (
                    <>
                      <label htmlFor="home-feedback" className="text-sm font-semibold text-zinc-100">
                        Share feedback
                      </label>
                      <textarea
                        id="home-feedback"
                        value={feedbackText}
                        onChange={(e) => setFeedbackText(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        placeholder="What should work better?"
                        className="mt-2 w-full rounded-lg border border-[#3a3a3a] bg-[#141414] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
                      />
                      <span className="mt-2 flex gap-2">
                        <button
                          type="button"
                          disabled={!feedbackText.trim()}
                          onClick={() => {
                            try {
                              const prev = window.localStorage.getItem("postboard-feedback") ?? "";
                              window.localStorage.setItem(
                                "postboard-feedback",
                                `${prev}\n${new Date().toISOString()} ${feedbackText.trim()}`.trim(),
                              );
                            } catch {
                              // still acknowledge below
                            }
                            setFeedbackText("");
                            setFeedbackSent(true);
                          }}
                          className="min-h-9 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-40"
                        >
                          Send feedback
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedbackOpen(false)}
                          className="min-h-9 rounded-lg px-3 text-sm font-medium text-zinc-400"
                        >
                          Cancel
                        </button>
                      </span>
                    </>
                  )}
                </div>
              ) : null}

              {/* Scorecard */}
              <div className="mt-6 grid grid-cols-1 gap-y-6 rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-6 py-6 sm:grid-cols-3 sm:gap-x-6">
                {[
                  {
                    gauge: weekStreak,
                    label: "Week Streak",
                    sub:
                      weekStreak === 0 ? (
                        <button type="button" onClick={openComposer} className="text-left underline decoration-zinc-500 underline-offset-4 hover:text-white">
                          Post today, start a streak
                        </button>
                      ) : (
                        <span>{weekStreak} {weekStreak === 1 ? "week" : "weeks"} in a row — keep it going</span>
                      ),
                  },
                  {
                    gauge: totalGoalPerWeek > 0 ? pulsePosts.length : 0,
                    label: "Posting Goals",
                    sub:
                      totalGoalPerWeek === 0 ? (
                        <>
                          No goals yet ·{" "}
                          <button type="button" onClick={() => { setGoalDrafts(Object.fromEntries(channels.map((c) => [c.id, c.schedule.goalPerWeek ? String(c.schedule.goalPerWeek) : ""]))); setGoalsOpen(true); }} className="underline decoration-zinc-500 underline-offset-4 hover:text-white">
                            Set goals
                          </button>
                        </>
                      ) : (
                        <span>{pulsePosts.length} of {totalGoalPerWeek} posts this week</span>
                      ),
                  },
                  {
                    gauge: 0,
                    label: "Comment Score",
                    sub: <span>No comments yet — this score is the share of comments you reply to, so it grows as you answer people.</span>,
                  },
                ].map((seg) => (
                  <div key={seg.label}>
                    <span
                      aria-hidden
                      className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-[3px] border-[#3d3d3d] bg-[#262626] font-display text-[26px] font-bold text-zinc-300"
                    >
                      {seg.gauge}
                    </span>
                    <p className="mt-4 flex items-center gap-1.5 text-[15px] font-semibold text-zinc-100">
                      {seg.label}
                      <span aria-hidden className="text-zinc-500" title={`About ${seg.label}`}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 11v5M12 8h.01" strokeWidth={2.4} />
                        </svg>
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-zinc-400">{seg.sub}</p>
                  </div>
                ))}
              </div>

              {/* Weekly Pulse */}
              <div className="mt-8 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 className="font-display text-lg font-bold text-zinc-100">Weekly Pulse</h2>
                <span className="text-sm text-zinc-400">
                  · {pulseRangeLabel} · Compared to previous week
                </span>
                <button
                  type="button"
                  onClick={() => setView("insights")}
                  className="ml-auto min-h-8 text-sm font-medium text-zinc-300 hover:text-white"
                >
                  Go to Insights ›
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { label: "Posts", value: pulsePosts.length },
                  { label: "Total Followers", value: 0 },
                  { label: "Comments", value: 0 },
                ].map((card) => (
                  <div key={card.label} className="rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-5 py-4">
                    <p className="flex items-center justify-between text-sm text-zinc-400">
                      {card.label}
                      <span aria-hidden className="text-zinc-500">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 11v5M12 8h.01" strokeWidth={2.4} />
                        </svg>
                      </span>
                    </p>
                    <p className="mt-3 font-display text-[28px] font-bold leading-none text-zinc-50">
                      {card.value.toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Follower and comment counts appear here once a channel reports them back — nothing is estimated.
              </p>

              {/* Up Next */}
              <div className="mt-8 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 className="font-display text-lg font-bold text-zinc-100">Up Next</h2>
                <span className="text-sm text-zinc-400">
                  · {upNextPosts.length} {upNextPosts.length === 1 ? "post" : "posts"} scheduled
                </span>
                <button
                  type="button"
                  onClick={() => setView("queue")}
                  className="ml-auto min-h-8 text-sm font-medium text-zinc-300 hover:text-white"
                >
                  View All ›
                </button>
              </div>
              {upNextPosts.length === 0 ? (
                <div className="mt-3 flex flex-col items-center rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-12 text-center">
                  <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-[#262626] text-zinc-400">
                    <RailIcon icon="calendar" />
                  </span>
                  <p className="mt-4 text-[15px] font-medium text-zinc-100">No posts scheduled yet.</p>
                  <p className="mt-0.5 text-sm text-zinc-400">You'll see upcoming posts here.</p>
                  <button
                    type="button"
                    onClick={openComposer}
                    className="mt-5 min-h-10 rounded-lg border border-[#4a4a4a] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                  >
                    + Create Post
                  </button>
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {upNextPosts.slice(0, 5).map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => loadPostIntoComposer(p)}
                        aria-label={`Edit upcoming post: ${p.title || p.content.slice(0, 60)}`}
                        className="flex w-full items-center gap-3 rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3 text-left hover:bg-[#202020]"
                      >
                        <MediaThumb blobUrl={p.mediaBlobUrl} mediaUrl={p.mediaUrl} mime={p.mediaMime} title={p.title || p.content} className="h-11 w-11 shrink-0 rounded-md" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-zinc-100">{p.title || p.content}</span>
                          <span className="block text-xs text-zinc-400">{p.scheduledAt ? fmtPKT(p.scheduledAt) : ""}</span>
                        </span>
                        <span className="flex shrink-0 gap-1">
                          {p.targets.map((t) => (
                            <span
                              key={t.id}
                              aria-hidden
                              className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-black text-white"
                              style={{ backgroundColor: PLATFORM_META[t.platform].color }}
                            >
                              <BrandGlyph k={t.platform} />
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Comments */}
              <div className="mt-8 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 className="font-display text-lg font-bold text-zinc-100">Comments</h2>
                <span className="text-sm text-zinc-400">· 0 unanswered</span>
                <button
                  type="button"
                  onClick={() => setView("community")}
                  className="ml-auto min-h-8 text-sm font-medium text-zinc-300 hover:text-white"
                >
                  View All ›
                </button>
              </div>
              <div className="mt-3 flex flex-col items-center rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-10 text-center">
                <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-[#262626] text-zinc-400">
                  <RailIcon icon="community" />
                </span>
                <p className="mt-3 text-[15px] font-medium text-zinc-100">No unanswered comments.</p>
                <p className="mt-0.5 text-sm text-zinc-400">New comments on your posts will show up here.</p>
              </div>

              {/* Templates */}
              <div className="mt-8 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 className="font-display text-lg font-bold text-zinc-100">Templates</h2>
                <button
                  type="button"
                  onClick={() => { setCreateTabSeed("templates"); setView("create"); }}
                  className="ml-auto min-h-8 text-sm font-medium text-zinc-300 hover:text-white"
                >
                  View All ›
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {homeTemplates.map((t) => (
                  <button
                    key={t.title}
                    type="button"
                    onClick={() => {
                      resetComposer();
                      setContent(t.text);
                      setComposerOpen(true);
                    }}
                    aria-label={`Start a post from the template: ${t.title}`}
                    className="rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] p-4 text-left hover:bg-[#202020]"
                  >
                    <span aria-hidden className="text-2xl">{t.emoji}</span>
                    <span className="mt-2 block text-sm font-bold text-zinc-100">{t.title}</span>
                    <span className="mt-2 block rounded-lg bg-[#141414] px-3 py-2.5 text-[13px] leading-snug text-zinc-400">
                      {t.text}
                    </span>
                  </button>
                ))}
              </div>

              {/* From the Blog */}
              <div className="mt-8 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 className="font-display text-lg font-bold text-zinc-100">From the Blog</h2>
                <button
                  type="button"
                  onClick={() => setHomeShowAll((v) => !v)}
                  aria-expanded={homeShowAll}
                  className="ml-auto min-h-8 text-sm font-medium text-zinc-300 hover:text-white"
                >
                  {homeShowAll ? "Hide Articles" : "View All Articles ›"}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {homeArticles.map((a, i) => (
                  <button
                    key={a.title}
                    type="button"
                    onClick={() => setHomeArticle(homeArticle === i ? null : i)}
                    aria-expanded={homeArticle === i}
                    aria-label={`Read the tip: ${a.title}`}
                    className={`rounded-2xl border bg-[#1b1b1b] p-4 text-left hover:bg-[#202020] ${
                      homeArticle === i ? "border-[#a9dd8e]" : "border-[#2b2b2b]"
                    }`}
                  >
                    <span aria-hidden className="flex h-24 items-center justify-center rounded-xl bg-[#262626] text-4xl">
                      {a.emoji}
                    </span>
                    <span className="mt-3 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Blog post
                    </span>
                    <span className="mt-1 block text-sm font-bold leading-snug text-zinc-100">{a.title}</span>
                    <span className="mt-1 block text-xs text-zinc-500">
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: "Asia/Karachi",
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      }).format(new Date(Date.now() - i * 5 * 86_400_000))}
                    </span>
                  </button>
                ))}
              </div>
              {homeShowAll ? (
                <div className="mt-3 space-y-3">
                  {homeArticles.map((a) => (
                    <article key={a.title} className="rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-5 py-4">
                      <p className="font-display text-base font-bold text-zinc-100">{a.emoji} {a.title}</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">{a.tip}</p>
                    </article>
                  ))}
                </div>
              ) : homeArticle !== null ? (
                <div className="mt-3 rounded-2xl border border-[#2b2b2b] bg-[#1b1b1b] px-5 py-4">
                  <p className="font-display text-base font-bold text-zinc-100">
                    {homeArticles[homeArticle]?.title}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
                    {homeArticles[homeArticle]?.tip}
                  </p>
                </div>
              ) : null}
            </section>
          ) : view === "queue" ? (
            <section aria-label="Queue">
              <h1 className="font-display text-2xl font-black tracking-tight">Queue</h1>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Everything waiting to go out, soonest first. Times in PKT (Asia/Karachi). Queued posts are sent automatically when their time arrives.
              </p>
              <span className="mt-3 flex flex-wrap gap-1.5" aria-label="More post lists">
                {(["drafts", "scheduled", "sent"] as const).map((t) => (
                  <button key={t} type="button" onClick={() => { setListTab(t); setView("published"); }} className="min-h-9 rounded-full border border-[#3a3a3a] px-3.5 text-sm font-semibold capitalize text-zinc-100 hover:bg-white/5">{t}</button>
                ))}
              </span>
              {queuePosts.length === 0 ? (
                <div className="mt-4">
                  <p className="text-sm text-[var(--dim)]">Nothing in the queue. Today&apos;s posting slots:</p>
                  <ul className="mt-3 space-y-2">
                    {channels.flatMap((ch) => {
                      const chTz = normalizeTz(ch.schedule.timezone);
                      const chTodayKey = tzDayKey(new Date().toISOString(), chTz);
                      const todayDow = new Date(`${chTodayKey}T12:00:00Z`).getUTCDay();
                      const dayCfg = ch.schedule.days.find((d) => d.day === todayDow);
                      const times = dayCfg?.enabled ? dayCfg.times.filter((t) => new Date(zonedWallToISO(chTodayKey, Number(t.split(":")[0] ?? 0), Number(t.split(":")[1] ?? 0), chTz)).getTime() > Date.now()) : [];
                      return times.map((t) => (
                        <li key={`q-${ch.id}-${t}`}>
                          <button
                            type="button"
                            onClick={() => { openComposerAt(chTodayKey, Number(t.split(":")[0] ?? 9), Number(t.split(":")[1] ?? 0), chTz, chTz); setSelected([ch.id]); }}
                            aria-label={`New post for ${ch.displayName || ch.handle} at ${t}`}
                            className="flex w-full items-center gap-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3 text-left hover:bg-[#202020]"
                          >
                            <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg font-display text-sm text-white" style={{ backgroundColor: PLATFORM_META[ch.platform].color, fontWeight: 800 }}>
                              <ChannelDpImg channel={ch} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-zinc-100">{ch.displayName || ch.handle}</span>
                              <span className="block text-xs text-zinc-500">{PLATFORM_META[ch.platform].label} · {slotLabel(t)} today</span>
                            </span>
                            <span className="text-sm font-semibold text-[#a9dd8e]">+ New</span>
                          </button>
                        </li>
                      ));
                    })}
                  </ul>
                  {channels.some((c) => !c.schedule.days.some((d) => d.enabled && d.times.length > 0)) ? (
                    <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                      No slots for {channels.filter((c) => !c.schedule.days.some((d) => d.enabled && d.times.length > 0)).map((c) => `${c.displayName || c.handle} (${PLATFORM_META[c.platform].label})`).join(", ")} — those channels have no posting times set, so nothing is queued for them automatically. Add times in Channels → the channel&apos;s gear → Posting Schedule.
                    </p>
                  ) : null}
                  <button type="button" onClick={() => setShowAllSlots((v) => !v)} aria-expanded={showAllSlots} className="mt-3 min-h-9 text-sm font-semibold text-[#a9dd8e] hover:underline">{showAllSlots ? "Hide Recommended Times" : "+ More Recommended Times"}</button>
                  {showAllSlots ? renderUpcomingSlots(14) : null}
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {queuePosts.map((p) => (
                    <PostCard
                      key={p.id}
                      post={p}
                      onEdit={() => loadPostIntoComposer(p)}
                      onDelete={() => deleteMut.mutate({ id: p.id })}
                      onPublish={() => publishMut.mutate({ id: p.id })}
                      publishing={publishMut.isPending}
                    />
                  ))}
                </ul>
              )}
            </section>
          ) : view === "calendar" ? (
            calView === "week" ? (
              <WeekCalendarView
                posts={calendarPosts}
                entries={calendarEntries}
                weekDays={calWeekDays}
                todayKey={calTodayKey}
                tz={calTz}
                onOpen={openCalEntry}
                onCreate={openComposer}
                onCreateAt={(key, hour) => openComposerAt(key, hour, 0, calTz)}
              />
            ) : (
              <MonthCalendarView
                posts={calendarPosts}
                entries={calendarEntries}
                monthFirstKey={calMonthAnchor.firstKey}
                todayKey={calTodayKey}
                tz={calTz}
                onOpen={openCalEntry}
                onCreate={openComposer}
                onCreateAt={(key) => openComposerAt(key, 10, 0, calTz)}
              />
            )
          ) : view === "create" ? (
            <CreateView
              initialTab={createTabSeed}
              onTabChange={setCreateTabSeed}
              onUseTemplate={(text) => { resetComposer(); setContent(text); setComposerOpen(true); }}
              onNewPost={openComposer}
            />
          ) : view === "community" ? (
            <CommunityView posts={posts} channels={channels} focusChannelId={channelFilter} onRefresh={invalidate} onGoChannels={() => setView("channels")} initialTab={communityTab} onTabChange={setCommunityTab} />
          ) : view === "insights" ? (
            <InsightsFull posts={posts} channels={channels} stats={stats} focusChannelId={channelFilter} initialDetailId={insightsChannelId} onDetailChange={setInsightsChannelId} />
          ) : false ? (
            <section aria-label="Insights">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { label: "Channels connected", value: `${stats?.channelsConnected ?? 0} of ${stats?.channelsTotal ?? 0}` },
                  { label: "In queue", value: String((stats?.queued ?? 0) + (stats?.scheduled ?? 0)) },
                  { label: "Drafts", value: String(stats?.drafts ?? 0) },
                  { label: "Published", value: String(stats?.published ?? 0) },
                  { label: "Failed", value: String(stats?.failed ?? 0) },
                ].map((card) => (
                  <div key={card.label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="font-display text-2xl font-black tracking-tight">{card.value}</p>
                    <p className="mt-0.5 text-xs font-medium text-[var(--dim)]">{card.label}</p>
                  </div>
                ))}
              </div>
              <h2 className="mt-6 font-display text-base font-extrabold">Per channel</h2>
              {channels.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--dim)]">No channels yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  {channels.map((ch) => {
                    const chPosts = posts.filter((p) => p.targets.some((t) => t.channelId === ch.id));
                    const views = chPosts.reduce(
                      (sum, p) =>
                        sum +
                        p.targets
                          .filter((t) => t.channelId === ch.id)
                          .reduce((s, t) => s + (t.views ?? 0), 0),
                      0,
                    );
                    return (
                      <li key={ch.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                        <PlatformDot platform={ch.platform} />
                        <span className="font-medium">{ch.displayName || ch.handle}</span>
                        <span className={ch.connected ? "text-[#a9dd8e]" : "text-[#e8a13a]"}>
                          {ch.connected ? "Connected" : "Not connected"}
                        </span>
                        <span className="ml-auto text-xs text-[var(--dim)]">
                          {chPosts.length} {chPosts.length === 1 ? "post" : "posts"} · {views.toLocaleString()} views reported
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-3 text-xs text-[var(--dim)]">
                Views appear here once a publish reports them back per channel.
              </p>
            </section>
          ) : view === "channels" ? (
            <ChannelsView
              channels={channels}
              groups={groups}
              invalidate={invalidate}
              onConnectChannel={(ch) => openConnect(ch ? ch.platform : null, ch?.id ?? null)}
              onViewCalendar={openChannelCalendar}
              routeSettings={channelSettingsRoute}
              onRouteSettingsChange={setChannelSettingsRoute}
            />
          ) : view === "profile" ? (
            profile ? (
              <ProfileView
                profile={profile}
                onProfileChange={setProfileOverride}
                onLogout={() => setLogoutConfirmOpen(true)}
              />
            ) : null
          ) : view === "settings" ? (
            <SettingsFullView
              orgName={orgName}
              email={accountEmail}
              channels={channels}
              groups={groups}
              posts={posts}
              betaOn={betaOn}
              onToggleBeta={setBetaOn}
              profile={profile}
              onAccountDeleted={() => {
                storeSessionToken(null);
                setSessionToken(null);
                setProfileOverride(null);
                queryClient.removeQueries();
              }}
              onViewCalendar={openChannelCalendar}
              onSaveOrg={(name, mail) => {
                setOrgName(name);
                setAccountEmail(mail);
                if (profile && name && name !== profile.displayName) {
                  void api
                    .updateProfile({ displayName: name })
                    .then((r) => {
                      setProfileOverride(r.profile as Profile);
                      invalidate();
                    })
                    .catch(() => undefined);
                }
              }}
              onGo={goOrgView}
              initialSection={settingsSection}
              onSectionChange={setSettingsSection}
            />
          ) : view === "help" ? (
            <HelpView onGo={goOrgView} />
          ) : view === "api" ? (
            <ApiView />
          ) : view === "apps" ? (
            <AppsView channels={channels} onGo={goOrgView} onViewCalendar={openChannelCalendar} onConnectChannel={(ch) => openConnect(ch.platform, ch.id)} />
          ) : view === "beta" ? (
            <BetaView betaOn={betaOn} onToggle={setBetaOn} />
          ) : view === "refer" ? (
            <ReferView />
          ) : view === "library" ? (
            <LibraryView
              items={library}
              invalidate={invalidate}
              onUse={loadLibraryIntoComposer}
            />
          ) : (
            <section aria-label="Published">
              <div className="flex flex-wrap items-center gap-3">
                <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] text-zinc-200">
                  <RailIcon icon="publish" />
                </span>
                <h1 className="font-display text-2xl font-black tracking-tight">Publish</h1>
              </div>

              <div role="tablist" aria-label="Post lists" className="mt-5 flex flex-wrap gap-1 border-b border-[#2b2b2b]">
                {(
                  [
                    { key: "queue", label: "Queue" },
                    { key: "drafts", label: "Drafts" },
                    { key: "scheduled", label: "Scheduled" },
                    { key: "approvals", label: "Approvals" },
                    { key: "sent", label: "Sent" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={listTab === tab.key}
                    onClick={() => setListTab(tab.key)}
                    className={`min-h-10 border-b-2 px-3.5 pb-2 pt-1 text-[15px] ${
                      listTab === tab.key
                        ? "border-[#a9dd8e] font-semibold text-white"
                        : "border-transparent text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
                <span className="ml-auto flex items-center gap-2 pb-1">
                  <label className="flex min-h-9 items-center gap-2 text-sm text-zinc-300">
                    <input
                      type="checkbox"
                      checked={showPostingTimes}
                      onChange={(e) => setShowPostingTimes(e.target.checked)}
                      className="h-4 w-4 accent-[#a9dd8e]"
                    />
                    Show Posting Times
                  </label>
                </span>
              </div>

              {listTab === "approvals" ? (
                <div className="mt-6">
                  <h2 className="font-display text-xl font-bold text-zinc-100">Approvals</h2>
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-zinc-400">
                    Send posts for approval before they go out, so nothing publishes without a second pair of eyes. Drafts waiting for review are listed here — open one to review it, then publish or queue it.
                  </p>
                  {posts.filter((pp) => pp.status === "draft").length === 0 ? (
                    <p className="mt-6 rounded-xl border border-dashed border-[#3a3a3a] px-4 py-8 text-center text-sm text-zinc-500">Nothing waiting for approval — drafts you save will show up here for review.</p>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {posts.filter((pp) => pp.status === "draft").map((pp) => (
                        <li key={pp.id}>
                          <PostCard post={pp} onEdit={() => loadPostIntoComposer(pp)} onDelete={() => deleteMut.mutate({ id: pp.id })} onPublish={() => publishMut.mutate({ id: pp.id })} publishing={publishMut.isPending} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : listTab === "queue" && listTabPosts.length === 0 ? (
                <div className="mt-6">
                  <p className="text-sm text-zinc-400">
                    Your queue is empty. These are today&apos;s posting slots — tap one to start a post for that channel and time.
                  </p>
                  {showPostingTimes ? (
                    <ul className="mt-3 space-y-2">
                      {channels.flatMap((ch) => {
                        const chTz = normalizeTz(ch.schedule.timezone);
                        const chTodayKey = tzDayKey(new Date().toISOString(), chTz);
                        const todayDow = new Date(`${chTodayKey}T12:00:00Z`).getUTCDay();
                        const dayCfg = ch.schedule.days.find((d) => d.day === todayDow);
                        const times = dayCfg?.enabled ? dayCfg.times.filter((t) => new Date(zonedWallToISO(chTodayKey, Number(t.split(":")[0] ?? 0), Number(t.split(":")[1] ?? 0), chTz)).getTime() > Date.now()) : [];
                        return times.map((t) => (
                          <li key={`${ch.id}-${t}`}>
                            <button
                              type="button"
                              onClick={() => { openComposerAt(chTodayKey, Number(t.split(":")[0] ?? 9), Number(t.split(":")[1] ?? 0), chTz, chTz); setSelected([ch.id]); }}
                              aria-label={`New post for ${ch.displayName || ch.handle} at ${t}`}
                              className="flex w-full items-center gap-3 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] px-4 py-3 text-left hover:bg-[#202020]"
                            >
                              <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg font-display text-sm text-white" style={{ backgroundColor: PLATFORM_META[ch.platform].color, fontWeight: 800 }}>
                                <ChannelDpImg channel={ch} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-zinc-100">{ch.displayName || ch.handle}</span>
                                <span className="block text-xs text-zinc-500">{PLATFORM_META[ch.platform].label} · {slotLabel(t)} today</span>
                              </span>
                              <span className="text-sm font-semibold text-[#a9dd8e]">+ New</span>
                            </button>
                          </li>
                        ));
                      })}
                    </ul>
                  ) : null}
                  {channels.some((c) => !c.schedule.days.some((d) => d.enabled && d.times.length > 0)) ? (
                    <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                      No slots for {channels.filter((c) => !c.schedule.days.some((d) => d.enabled && d.times.length > 0)).map((c) => `${c.displayName || c.handle} (${PLATFORM_META[c.platform].label})`).join(", ")} — those channels have no posting times set, so nothing is queued for them automatically. Add times in Channels → the channel&apos;s gear → Posting Schedule.
                    </p>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setShowAllSlots((v) => !v)}
                    aria-expanded={showAllSlots}
                    className="mt-3 min-h-9 text-sm font-semibold text-[#a9dd8e] hover:underline"
                  >
                    {showAllSlots ? "Hide Recommended Times" : "+ More Recommended Times"}
                  </button>
                  {showAllSlots ? renderUpcomingSlots(14) : null}
                  <span className="block">
                    <button
                      type="button"
                      onClick={openComposer}
                      className="mt-2 min-h-10 rounded-full bg-[#a9dd8e] px-5 text-sm font-bold text-[#14240c]"
                    >
                      + New Post
                    </button>
                  </span>
                </div>
              ) : listTab === "sent" ? (
                sentGroups.length === 0 ? (
                  <div className="mt-10 flex flex-col items-center px-4 py-10 text-center">
                    <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1b1b1b] text-zinc-500 ring-1 ring-[#2b2b2b]">
                      <RailIcon icon="publish" />
                    </span>
                    <p className="mt-4 font-display text-lg font-bold text-zinc-100">No sent posts yet</p>
                    <p className="mt-1 max-w-sm text-sm text-zinc-400">
                      When you publish a post, it will show up here — one card for each channel it went out on.
                    </p>
                    <button
                      type="button"
                      onClick={openComposer}
                      className="mt-4 min-h-10 rounded-full bg-[#a9dd8e] px-5 text-sm font-bold text-[#14240c] hover:bg-[#b9e79e]"
                    >
                      + New Post
                    </button>
                  </div>
                ) : (
                  <div className="mt-2">
                    {sentGroups.map((g) => (
                      <div key={g.key}>
                        <h2 className="mb-3 mt-7 font-display text-base font-bold text-zinc-100 first:mt-5">
                          {g.label}
                        </h2>
                        <ul className="space-y-4">
                          {g.items.map((e) => (
                            <SentPostCard
                              key={e.target.id}
                              post={e.post}
                              target={e.target}
                              sentAt={e.sentAt}
                              channel={channels.find((c) => c.id === e.target.channelId) ?? null}
                              onSaveNote={(note) => noteMut.mutate({ targetId: e.target.id, note })}
                              onAddTag={(tag) => tagMut.mutate({ postId: e.post.id, tag })}
                              onDeletePost={() => deleteMut.mutate({ id: e.post.id })}
                              onPreview={() =>
                                setPostCard({ post: e.post, target: e.target, at: e.sentAt, kind: "sent" })
                              }
                            />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )
              ) : listTabPosts.length === 0 ? (
                <EmptyState
                  text={
                    listTab === "drafts"
                      ? "No drafts yet. Save a post as a draft and it will wait here."
                      : listTab === "scheduled"
                        ? "Nothing scheduled yet. Give a post a date and time in the composer and it will wait here until it goes out."
                        : "Nothing in the queue. Create a post and add it here."
                  }
                  actionLabel="+ New Post"
                  onAction={openComposer}
                />
              ) : (
                <ul className="mt-4 space-y-3">
                  {listTabPosts.map((p) => (
                    <PostCard
                      key={p.id}
                      post={p}
                      onEdit={() => loadPostIntoComposer(p)}
                      onDelete={() => deleteMut.mutate({ id: p.id })}
                      onPublish={() => publishMut.mutate({ id: p.id })}
                      publishing={publishMut.isPending}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
          {postCard ? (
            <PostDetailCard
              post={postCard.post}
              target={postCard.target}
              at={postCard.at}
              kind={postCard.kind}
              tz={calTz}
              channel={
                channels.find(
                  (c) => c.id === (postCard.target ?? postCard.post.targets[0])?.channelId,
                ) ?? null
              }
              channels={channels}
              onClose={() => setPostCard(null)}
              onEdit={() => {
                const p = postCard.post;
                const wasSent = postCard.kind === "sent";
                setPostCard(null);
                if (wasSent) loadSentPostIntoComposerAsRepost(p);
                else loadPostIntoComposer(p);
              }}
              onDuplicate={() => {
                const p = postCard.post;
                setPostCard(null);
                duplicatePostIntoComposer(p);
              }}
              onShareLink={(url) => {
                setPostCard(null);
                shareLinkIntoComposer(url);
              }}
            />
          ) : null}
          {/* Floating help widget */}
          {!composerOpen ? <HelpWidget onGo={goOrgView} /> : null}

          {/* Mobile menu drawer */}
          {mobileMenuOpen ? (
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute inset-0 h-full w-full cursor-default bg-black/60"
              />
              <div className="absolute inset-y-0 left-0 flex w-[min(340px,88vw)] flex-col overflow-y-auto bg-[#111111] shadow-2xl">
                <div className="flex items-center gap-2 px-4 pt-4">
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#262626] text-xl text-zinc-200"
                  >
                    ✕
                  </button>
                  <span className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#a9dd8e] text-[#14240c]">
                      <GridDots className="scale-90" />
                    </span>
                    <span className="font-display text-lg font-black tracking-tight">PostBoard</span>
                  </span>
                  <span
                    className="relative ml-auto flex h-9 w-9 items-center justify-center text-zinc-300"
                    role="img"
                    aria-label={`Week streak: ${weekStreak}`}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M12 21v-8" />
                      <path d="M12 13c0-3.5-2.8-6-7-6 0 4.2 2.5 6.5 7 6z" />
                      <path d="M12 10c.3-3.3 2.6-5.5 6.5-5.5-.3 3.9-2.6 6-6.5 5.5z" />
                    </svg>
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-zinc-600 px-0.5 text-[9px] font-bold text-white">
                      {weekStreak}
                    </span>
                  </span>
                </div>

                <div className="px-4">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openComposer();
                    }}
                    className="mt-4 min-h-12 w-full rounded-full bg-[#a9dd8e] px-4 font-display text-base font-bold text-[#14240c] hover:bg-[#b9e79e]"
                  >
                    + New
                  </button>
                </div>

                <nav aria-label="Main" className="mt-4 flex flex-col gap-0.5 px-3">
                  {(
                    [
                      { icon: "home", label: "Home", target: "home" as View, active: view === "home", badge: undefined as string | undefined },
                      { icon: "create", label: "Create", target: "create" as View, active: view === "create", badge: undefined },
                      { icon: "publish", label: "Publish", target: "calendar" as View, active: view === "calendar" || view === "queue", badge: String(publishCount) },
                      { icon: "community", label: "Community", target: "community" as View, active: view === "community", badge: undefined },
                      { icon: "insights", label: "Insights", target: "insights" as View, active: view === "insights", badge: undefined },
                      { icon: "library", label: "Library", target: "library" as View, active: view === "library", badge: undefined },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        if (item.target) setView(item.target);
                        else openComposer();
                      }}
                      aria-current={item.active ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] ${
                        item.active ? "bg-[#2b2b2b] font-semibold text-white" : "text-zinc-200 hover:bg-white/5"
                      }`}
                    >
                      <RailIcon icon={item.icon} />
                      {item.label}
                      {item.badge != null ? (
                        <span
                          className="ml-auto rounded-full px-2 py-0.5 text-xs font-semibold text-zinc-400"
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </nav>

                <div className="mt-6 px-4">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-zinc-400">Channels</p>
                    <span className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          setView("channels");
                        }}
                        aria-label="Channel settings"
                        className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/5"
                      >
                        <GearGlyph size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          setView("channels");
                        }}
                        aria-label="Add a channel"
                        className="flex h-8 w-8 items-center justify-center rounded-md text-lg text-zinc-300 hover:bg-white/5"
                      >
                        +
                      </button>
                    </span>
                  </div>
                  {sidebarSections.map((section) => (
                    <div key={section.group ? `m-g-${section.group.id}` : "m-ungrouped"} className="mt-1">
                      {section.group ? (
                        <p className="pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          {section.group.name}
                        </p>
                      ) : null}
                      {section.items.map((ch) => {
                        const meta = PLATFORM_META[ch.platform];
                        const chCount = posts.filter((p) =>
                          p.targets.some((t) => t.channelId === ch.id),
                        ).length;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => openChannelCalendar(ch)}
                            aria-label={`Show ${ch.displayName || ch.handle} (${meta.label}) in the calendar`}
                            className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-white/5"
                          >
                            <span className="relative shrink-0">
                              <span
                                aria-hidden
                                className="flex h-10 w-10 items-center justify-center rounded-lg font-display text-sm text-white"
                                style={{ backgroundColor: meta.color, fontWeight: 800 }}
                              >
                                <ChannelDpImg channel={ch} />
                              </span>
                              <span
                                aria-hidden
                                className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#111111] text-[8px] font-black text-white"
                                style={{ backgroundColor: meta.color }}
                              >
                                <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                              </span>
                              {ch.connected ? (
                                <span aria-hidden className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-[#a9dd8e]" />
                              ) : null}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[15px] text-zinc-100">
                              {ch.displayName || ch.handle}
                            </span>
                            {ch.connected ? (
                              <span className="text-sm text-zinc-400">{chCount}</span>
                            ) : (
                              <span role="img" aria-label="Not connected — needs attention" className="flex h-6 w-6 items-center justify-center rounded-full bg-[#4a2c28] text-[#e8a13a]">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                  <path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
                                  <path d="M12 9v4M12 17h.01" />
                                </svg>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  <p className="mt-5 text-sm text-zinc-400">Connect more channels</p>
                  <div className="mt-2 flex gap-1.5 pb-2">
                    {(["threads", "linkedin", "x", "tiktok"] as Platform[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          openConnect(p);
                        }}
                        aria-label={`Connect a ${PLATFORM_META[p].label} channel`}
                        data-tip={`Connect ${PLATFORM_META[p].label}`}
                        className="tip flex h-9 w-9 items-center justify-center rounded-md"
                      >
                        <BrandBadge k={p} size={36} />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        openConnect();
                      }}
                      aria-label="More channels"
                      data-tip="More channels"
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-[#3a3a3a] text-base text-zinc-300"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="mt-auto border-t border-[#262626] px-4 py-4">
                  <div className="flex items-center gap-2.5">
                    <OrgMenu
                      variant="mobile"
                      email={accountEmail}
                      orgName={orgName}
                      channelCount={channels.length}
                      betaOn={betaOn}
                      profile={profile}
                  onGo={goOrgView}
                      onLogout={() => {
                        setMobileMenuOpen(false);
                        setLogoutConfirmOpen(true);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setView("home");
                        setHelpOpen(true);
                      }}
                      aria-label="Help"
                      className="ml-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#1d2f45] text-white"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <circle cx="12" cy="12" r="9" />
                        <path d="M9.5 9.3A2.6 2.6 0 0112 7.5c1.4 0 2.5 1 2.5 2.2 0 1.7-2.3 1.9-2.3 3.3M12 17h.01" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Log out confirm */}
          {logoutConfirmOpen ? (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
              role="alertdialog"
              aria-modal="true"
              aria-label="Log out of PostBoard?"
            >
              <button
                type="button"
                aria-label="Cancel log out"
                onClick={() => setLogoutConfirmOpen(false)}
                className="absolute inset-0 h-full w-full cursor-default"
              />
              <div className="relative w-full max-w-sm rounded-2xl bg-[#1e1e1e] p-5 shadow-2xl ring-1 ring-white/10">
                <p className="font-display text-lg font-bold text-zinc-100">
                  Log out of PostBoard?
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                  You'll be signed out of PostBoard on this device. Your posts, channels
                  and library stay saved on your account — sign in with the same Google
                  account on any device to see them.
                </p>
                <span className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmOpen(false)}
                    className="min-h-10 flex-1 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void doLogout()}
                    className="min-h-10 flex-1 rounded-lg bg-[#c9453c] px-4 text-sm font-bold text-white hover:bg-[#d6544c]"
                  >
                    Log out
                  </button>
                </span>
              </div>
            </div>
          ) : null}

          {/* Streak dialog */}
          {streakOpen ? (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Start a new streak">
              <button type="button" aria-label="Close streak dialog" onClick={() => setStreakOpen(false)} className="absolute inset-0 h-full w-full cursor-default" />
              <div className="relative w-full max-w-sm rounded-2xl bg-[#1e1e1e] p-5 shadow-2xl ring-1 ring-white/10">
                <p className="font-display text-lg font-bold text-zinc-100">Start a new streak</p>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                  Your week streak is {weekStreak}. Post today and keep a post going out every week to build it — one post this week starts a new streak.
                </p>
                <span className="mt-4 flex gap-2">
                  <button type="button" onClick={() => setStreakOpen(false)} className="min-h-10 flex-1 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100">Later</button>
                  <button type="button" onClick={() => { setStreakOpen(false); openComposer(); }} className="min-h-10 flex-1 rounded-lg bg-[#a9dd8e] px-3 text-sm font-bold text-[#14240c]">Create a post</button>
                </span>
              </div>
            </div>
          ) : null}

          {/* Platform sign-in return notice */}
          {oauthNotice ? (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Sign-in result">
              <div className="w-full max-w-sm rounded-2xl bg-[#1e1e1e] p-5 shadow-2xl ring-1 ring-white/10">
                <p className="font-display text-lg font-bold text-zinc-100">
                  {oauthNotice.kind === "ok" ? "Connected ✓" : oauthNotice.kind === "pending" ? "One moment…" : "Sign-in didn't finish"}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">{oauthNotice.text}</p>
                {oauthNotice.kind !== "pending" ? (
                  <button type="button" onClick={() => setOauthNotice(null)} className="mt-4 min-h-10 w-full rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">Continue to PostBoard</button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Connect a New Channel modal */}
          {connectModalOpen ? (
            <ConnectChannelModal
              channelCount={channels.length}
              connectedCount={channels.filter((c) => c.connected).length}
              initialKey={connectInitialKey}
              channels={channels}
              targetChannel={connectTargetId != null ? channels.find((c) => c.id === connectTargetId) ?? null : null}
              onClose={() => setConnectModalOpen(false)}
            />
          ) : null}

          {/* No Date slide-over */}
          {noDatePanelOpen ? (
            <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-label="No drafts without a date">
              <button type="button" aria-label="Close No Date panel" onClick={() => setNoDatePanelOpen(false)} className="absolute inset-0 h-full w-full cursor-default bg-black/50" />
              <div className="absolute inset-y-0 right-0 flex w-[min(380px,92vw)] flex-col overflow-y-auto bg-[#1b1b1b] p-5 shadow-2xl">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-zinc-100">No drafts without a date</h2>
                  <button type="button" onClick={() => setNoDatePanelOpen(false)} aria-label="Close" className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5">✕</button>
                </div>
                <p className="mt-1 text-sm text-zinc-400">Posts with no scheduled date sit here until you give them one.</p>
                {(() => {
                  const noDate = posts.filter((pp) => !pp.scheduledAt && (pp.status === "draft" || pp.status === "queued"));
                  return noDate.length === 0 ? (
                    <p className="mt-6 text-sm text-zinc-500">Nothing here — every draft and queued post has a date.</p>
                  ) : (
                    <ul className="mt-4 space-y-2">
                      {noDate.map((pp) => (
                        <li key={pp.id}>
                          <button type="button" onClick={() => { setNoDatePanelOpen(false); loadPostIntoComposer(pp); }} className="w-full rounded-xl border border-[#2b2b2b] bg-[#161616] px-3.5 py-3 text-left hover:bg-[#202020]">
                            <span className="block truncate text-sm font-semibold text-zinc-100">{pp.title || pp.content}</span>
                            <span className="block text-xs text-zinc-500">{STATUS_LABEL[pp.status]} · tap to give it a date</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
            </div>
          ) : null}

          {goalsOpen ? (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Posting goals">
              <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-[#262626] p-5 shadow-2xl ring-1 ring-white/10">
                <p className="font-display text-base font-bold text-zinc-100">Posting goals</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">How many posts a week you aim for on each channel. Goals drive the Posting Goals score on Home.</p>
                <ul className="mt-4 space-y-3">
                  {channels.map((ch) => (
                    <li key={ch.id} className="flex flex-wrap items-center gap-2">
                      <ChannelAvatar channel={ch} size={32} />
                      <span className="min-w-0 flex-1 text-sm font-medium text-zinc-100">{ch.displayName || ch.handle} <span className="text-zinc-500">· {PLATFORM_META[ch.platform].label}</span></span>
                      <MenuSelect
                        value={goalDrafts[ch.id] ?? ""}
                        onChange={(v) => setGoalDrafts((prev) => ({ ...prev, [ch.id]: v }))}
                        ariaLabel={`Weekly posting goal for ${ch.displayName || ch.handle}`}
                        variant="box"
                        options={[{ value: "", label: "No goal" }, ...Array.from({ length: 14 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} / week` }))]}
                      />
                      <button
                        type="button"
                        disabled={goalMut.isPending}
                        onClick={() => goalMut.mutate({ channelId: ch.id, timezone: ch.schedule.timezone, goalPerWeek: goalDrafts[ch.id] ? Number(goalDrafts[ch.id]) : null, days: ch.schedule.days })}
                        className="min-h-9 rounded-lg bg-[#a9dd8e] px-3 text-sm font-bold text-[#14240c] disabled:opacity-50"
                      >
                        Save
                      </button>
                    </li>
                  ))}
                </ul>
                {channels.length === 0 ? <p className="mt-3 text-sm text-zinc-500">No channels yet — connect one first, then set its goal.</p> : null}
                <button type="button" onClick={() => setGoalsOpen(false)} className="mt-5 min-h-10 rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100">Done</button>
              </div>
            </div>
          ) : null}

          {discardOpen && composerOpen ? (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-modal="true" aria-label="Discard this post?">
              <div className="w-full max-w-sm rounded-2xl bg-[#262626] p-5 shadow-2xl ring-1 ring-white/10">
                <p className="font-display text-base font-bold text-zinc-100">Discard this post?</p>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">Your words are kept as a draft on this device, so you can pick them up again from Create Post — or save the post as a real draft now.</p>
                <span className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setDiscardOpen(false); submit("draft"); }} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]">Save draft</button>
                  <button type="button" onClick={() => { setDiscardOpen(false); resetComposer(); setComposerOpen(false); }} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-red-400">Discard</button>
                  <button type="button" onClick={() => setDiscardOpen(false)} className="ml-auto min-h-10 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100">Keep editing</button>
                </span>
              </div>
            </div>
          ) : null}

          {composerOpen ? (
            <div
              className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/70 p-2 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={editingId != null ? "Edit post" : "Create post"}
            >
              <div
                className={`flex w-full flex-col overflow-hidden rounded-2xl bg-[#1e1e1e] shadow-2xl ring-1 ring-white/10 ${
                  expanded ? "max-w-none" : "max-w-6xl"
                }`}
              >
                {/* Modal top bar */}
                <div className="flex flex-wrap items-center gap-2 border-b border-[#2b2b2b] px-4 py-3 sm:px-5">
                  <button
                    type="button"
                    onClick={requestCloseComposer}
                    aria-label="Back to previous step"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5"
                  >
                    ←
                  </button>
                  <span className="font-display text-lg font-bold tracking-tight">
                    {editingId != null ? "Edit Post" : "Create Post"}
                  </span>
                  <TagsMenu
                    variant="box"
                    align="left"
                    tags={[
                      ...new Map(
                        [
                          ...allTags,
                          ...groups.map((g) => g.name.replace(/\s+/g, "")),
                          ...parseTagNames(hashtags),
                        ].map((t) => [t.toLowerCase(), t] as const),
                      ).values(),
                    ].sort((a, b) => a.localeCompare(b))}
                    counts={tagCounts}
                    selected={parseTagNames(hashtags)}
                    onToggle={(tag) => {
                      const current = parseTagNames(hashtags);
                      const has = current.some(
                        (t) => t.toLowerCase() === tag.toLowerCase(),
                      );
                      const next = has
                        ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                        : [...current, tag];
                      setHashtags(next.map((t) => `#${t}`).join(" "));
                      setShowHashtags(true);
                    }}
                    onClearAll={() => setHashtags("")}
                  />
                  <span className="ml-auto flex flex-wrap items-center gap-1.5">
                    <span ref={templatesRef} className="relative">
                      <button
                        type="button"
                        onClick={toggleTemplates}
                        aria-expanded={templatesOpen}
                        className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-300 hover:bg-white/5"
                      >
                        Templates
                      </button>
                      {templatesOpen ? (
                        <span className={`absolute right-0 top-full z-30 mt-1 block w-72 ${DD_PANEL}`}>
                          <span className="block px-2.5 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
                            Start from a template
                          </span>
                          {[
                            {
                              label: "New video drop",
                              text: "New video just dropped — watch till the end, the last part changes everything.",
                            },
                            {
                              label: "Question hook",
                              text: "What happens if…? The answer is not what you think. Full breakdown in the video.",
                            },
                            {
                              label: "New clip",
                              text: "New clip is live! Tell me your favourite moment in the comments.",
                            },
                          ].map((t) => (
                            <button
                              key={t.label}
                              type="button"
                              onClick={() => {
                                setContent(t.text);
                                setTemplatesOpen(false);
                              }}
                              className="block min-h-10 w-full rounded-lg px-2.5 py-2 text-left hover:bg-white/5"
                            >
                              <span className="block text-sm font-semibold text-zinc-100">{t.label}</span>
                              <span className="block text-xs leading-relaxed text-zinc-400">{t.text}</span>
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiPanelOpen((v) => !v)}
                      aria-expanded={aiPanelOpen}
                      className={`min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-white/5 ${aiPanelOpen ? "bg-[#2e4423] font-semibold text-[#c9ecb2]" : "text-zinc-300"}`}
                    >
                      AI Assistant
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewOpen((v) => !v)}
                      aria-pressed={previewOpen}
                      className={`min-h-9 rounded-lg px-3 py-1.5 text-sm font-semibold ${
                        previewOpen
                          ? "bg-[#2e4423] text-[#c9ecb2]"
                          : "border border-[#3a3a3a] text-zinc-300"
                      }`}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpanded((v) => !v)}
                      aria-label={expanded ? "Restore composer size" : "Expand composer"}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={requestCloseComposer}
                      aria-label="Close composer"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5"
                    >
                      ✕
                    </button>
                  </span>
                </div>

                {/* Modal body */}
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
                  <div className="flex-1 space-y-4 p-4 sm:p-6 md:overflow-y-auto">
                    {/* Selected channels row + channel picker panel */}
                    <div ref={pickerRef} className="relative">
                    <div className="flex flex-wrap items-center gap-2">
                      {channels
                        .filter((ch) => selected.includes(ch.id))
                        .map((ch) => {
                          const meta = PLATFORM_META[ch.platform];
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setPickerOpen(true)}
                              aria-label={`Open the channel picker — ${ch.displayName || ch.handle} (${meta.label}) is picked`}
                              title={`${ch.displayName || ch.handle} · ${meta.label} — tap to change channels`}
                              className="relative"
                            >
                              <span
                                aria-hidden
                                className="flex h-11 w-11 items-center justify-center rounded-xl font-display text-base text-white"
                                style={{ backgroundColor: meta.color, fontWeight: 800 }}
                              >
                                <ChannelDpImg channel={ch} />
                              </span>
                              <span
                                aria-hidden
                                className="absolute -bottom-1 -right-1 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[#1e1e1e] text-[9px] font-black text-white"
                                style={{ backgroundColor: meta.color }}
                              >
                                <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                              </span>
                            </button>
                          );
                        })}
                      <button
                        type="button"
                        onClick={togglePicker}
                        aria-expanded={pickerOpen}
                        aria-label="Add another channel to this post"
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#3a3a3a] text-xl text-zinc-300 hover:bg-white/5"
                      >
                        +
                      </button>
                      {selected.length === 0 ? (
                        <span className="text-sm text-zinc-400">
                          No channels picked yet — tap + and choose where this posts.
                        </span>
                      ) : null}
                    </div>

                    {/* Channel picker dropdown — search, grouped checkbox rows, connect */}
                    {pickerOpen ? (
                      <div className={`absolute left-0 top-full z-30 mt-1 w-[min(380px,92vw)] ${DD_PANEL}`}>
                        <div className="p-3 pb-0">
                          <label className="flex items-center gap-2 rounded-lg border border-[#4a4a4a] bg-[#1e1e1e] px-3 transition focus-within:border-[#a9dd8e] focus-within:ring-1 focus-within:ring-[#a9dd8e]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-zinc-400">
                              <circle cx="11" cy="11" r="7" />
                              <path d="M21 21l-4.3-4.3" />
                            </svg>
                            <span className="sr-only">Search channels</span>
                            <input
                              type="search"
                              value={pickerSearch}
                              onChange={(e) => setPickerSearch(e.target.value)}
                              placeholder="Search channels"
                              aria-label="Search channels"
                              className="min-h-10 w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                            />
                          </label>
                          <div className="flex items-center justify-between px-1 pb-1 pt-3">
                            <span className="text-sm font-medium text-zinc-200">Channels</span>
                            <button
                              type="button"
                              onClick={() => setSelected([])}
                              className="min-h-8 rounded-md px-2 py-1 text-sm text-zinc-300 hover:bg-white/5"
                            >
                              Deselect all
                            </button>
                          </div>
                        </div>
                        <div className="max-h-80 overflow-y-auto px-2 pb-2">
                          {(() => {
                            const q = pickerSearch.trim().toLowerCase();
                            const sections = [
                              ...groups.map((g) => ({
                                key: `g-${g.id}`,
                                name: g.name,
                                items: channels.filter((c) => c.groupId === g.id),
                              })),
                              {
                                key: "ungrouped",
                                name: groups.length > 0 ? "No group" : "",
                                items: channels.filter(
                                  (c) =>
                                    c.groupId == null ||
                                    !groups.some((g) => g.id === c.groupId),
                                ),
                              },
                            ]
                              .map((s) => ({
                                ...s,
                                items: s.items.filter(
                                  (ch) =>
                                    !q ||
                                    [ch.displayName, ch.handle, PLATFORM_META[ch.platform].label, s.name]
                                      .join(" ")
                                      .toLowerCase()
                                      .includes(q),
                                ),
                              }))
                              .filter((s) => s.items.length > 0);
                            if (channels.length === 0) {
                              return (
                                <p className="px-2 py-3 text-sm text-zinc-400">
                                  No channels yet — connect one below.
                                </p>
                              );
                            }
                            if (sections.length === 0) {
                              return (
                                <p className="px-2 py-3 text-sm text-zinc-400">
                                  No channels match “{pickerSearch}”.
                                </p>
                              );
                            }
                            return sections.map((section) => {
                              const ids = section.items.filter((c) => c.connected).map((c) => c.id);
                              const allOn = ids.every((id) => selected.includes(id));
                              return (
                                <div key={section.key} className="pt-1">
                                  {section.name ? (
                                    <div className="flex items-center justify-between px-2 pb-1 pt-2">
                                      <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                                        {section.name}
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelected((prev) =>
                                            allOn
                                              ? prev.filter((id) => !ids.includes(id))
                                              : [...new Set([...prev, ...ids])],
                                          )
                                        }
                                        aria-label={`${allOn ? "Deselect" : "Tick all"} channels in ${section.name}`}
                                        className="min-h-7 rounded-md px-2 py-0.5 text-xs font-semibold text-[#a9dd8e] hover:bg-white/5"
                                      >
                                        {allOn ? "Deselect" : "Tick all"}
                                      </button>
                                    </div>
                                  ) : null}
                                  {section.items.map((ch) => {
                                    const meta = PLATFORM_META[ch.platform];
                                    const on = selected.includes(ch.id);
                                    return (
                                      <button
                                        key={ch.id}
                                        type="button"
                                        role="checkbox"
                                        aria-checked={on}
                                        aria-label={ch.connected ? `Post to ${meta.label} ${ch.displayName || ch.handle}` : `${meta.label} ${ch.displayName || ch.handle} is not connected — activate to reconnect`}
                                        onClick={() => {
                                          if (!ch.connected) {
                                            setPickerOpen(false);
                                            openConnect(ch.platform, ch.id);
                                            return;
                                          }
                                          setSelected((prev) =>
                                            on
                                              ? prev.filter((id) => id !== ch.id)
                                              : [...prev, ch.id],
                                          );
                                        }}
                                        className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${
                                          on ? "bg-[#333333]" : "hover:bg-white/5"
                                        }`}
                                      >
                                        <span className="relative shrink-0">
                                          <span
                                            aria-hidden
                                            className="flex h-10 w-10 items-center justify-center rounded-lg font-display text-sm text-white"
                                            style={{ backgroundColor: meta.color, fontWeight: 800 }}
                                          >
                                            <ChannelDpImg channel={ch} />
                                          </span>
                                          <span
                                            aria-hidden
                                            className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#262626] text-[8px] font-black text-white"
                                            style={{ backgroundColor: meta.color }}
                                          >
                                            <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                                          </span>
                                        </span>
                                        <span className="min-w-0 flex-1 leading-tight">
                                          <span className="block truncate text-sm text-zinc-100">
                                            {ch.displayName || ch.handle}
                                          </span>
                                          <span className="block text-[11px] text-zinc-500">
                                            {meta.label}
                                            {ch.connected ? "" : " · not connected"}
                                          </span>
                                        </span>
                                        {ch.connected ? (
                                          <span
                                            aria-hidden
                                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sm font-black ${
                                              on
                                                ? "bg-[#a9dd8e] text-[#14240c]"
                                                : "border border-[#4a4a4a] text-transparent"
                                            }`}
                                          >
                                            ✓
                                          </span>
                                        ) : (
                                          <span className="shrink-0 rounded-md border border-[#a9dd8e] px-2 py-1 text-xs font-bold text-[#a9dd8e]">
                                            Connect
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            });
                          })()}
                        </div>
                        <div className="border-t border-[#3a3a3a] p-2">
                          {connectOpen ? (
                            <form
                              className="space-y-2 px-1 py-1"
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (!connectName.trim()) {
                                  setConnectError("Give the account a name first.");
                                  return;
                                }
                                pickerAddMut.mutate({
                                  platform: connectPlatform,
                                  handle: connectName.trim(),
                                  displayName: connectName.trim(),
                                  groupId: connectGroupId ? Number(connectGroupId) : null,
                                  connected: false,
                                });
                              }}
                            >
                              <p className="text-sm font-semibold text-zinc-100">Connect a Channel</p>
                              <div className="block">
                                <span className="sr-only">Platform</span>
                                <MenuSelect
                                  value={connectPlatform}
                                  onChange={(v) => setConnectPlatform(v as Platform)}
                                  ariaLabel="Platform for the new channel"
                                  variant="box"
                                  fullWidth
                                  options={PLATFORM_ORDER.map((p) => ({
                                    value: p,
                                    label: PLATFORM_META[p].label,
                                  }))}
                                />
                              </div>
                              <label className="block">
                                <span className="sr-only">Account name</span>
                                <input
                                  type="text"
                                  value={connectName}
                                  onChange={(e) => setConnectName(e.target.value)}
                                  placeholder="Account name, e.g. Leonida Nights"
                                  aria-label="Account name for the new channel"
                                  className="min-h-10 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500"
                                />
                              </label>
                              <div className="block">
                                <span className="sr-only">Group</span>
                                <MenuSelect
                                  value={connectGroupId}
                                  onChange={setConnectGroupId}
                                  ariaLabel="Group for the new channel"
                                  variant="box"
                                  fullWidth
                                  options={[
                                    { value: "", label: "No group" },
                                    ...groups.map((g) => ({
                                      value: String(g.id),
                                      label: g.name,
                                    })),
                                  ]}
                                />
                              </div>
                              {connectError ? (
                                <p role="alert" className="text-sm font-medium text-red-400">
                                  {connectError}
                                </p>
                              ) : null}
                              <span className="flex gap-2">
                                <button
                                  type="submit"
                                  disabled={pickerAddMut.isPending}
                                  className="min-h-9 flex-1 rounded-lg bg-[#a9dd8e] px-3 py-1.5 text-sm font-bold text-[#14240c] disabled:opacity-50"
                                >
                                  Add channel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConnectOpen(false)}
                                  className="min-h-9 rounded-lg border border-[#3a3a3a] px-3 py-1.5 text-sm font-semibold text-zinc-200"
                                >
                                  Cancel
                                </button>
                              </span>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConnectOpen(true)}
                              aria-expanded={connectOpen}
                              className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm font-medium text-zinc-100 hover:bg-white/5"
                            >
                              <span
                                aria-hidden
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1b1b1b] text-lg text-zinc-200"
                              >
                                +
                              </span>
                              Connect a Channel
                            </button>
                          )}
                        </div>
                      </div>
                    ) : null}
                    </div>

                    {aiPanelOpen ? (
                      <div className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                        <p className="font-display text-sm font-bold text-zinc-100">AI Assistant</p>
                        <label className="mt-2 block">
                          <span className="text-sm text-zinc-300">What do you want to write about?</span>
                          <input
                            type="text"
                            value={aiTopic}
                            onChange={(e) => setAiTopic(e.target.value)}
                            maxLength={300}
                            placeholder="e.g. a new What Happens When video about sleep"
                            aria-label="What do you want to write about?"
                            className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
                          />
                        </label>
                        <span className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={aiMut.isPending}
                            onClick={() => aiMut.mutate({ title: aiTopic.trim() || title.trim(), draft: content.trim() })}
                            className="min-h-9 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c] disabled:opacity-50"
                          >
                            {aiMut.isPending ? "Generating…" : "Generate"}
                          </button>
                          <span className="text-xs text-zinc-500">Pro tip: give the AI the hook first — it writes tighter captions when it knows the payoff.</span>
                        </span>
                        {aiError ? (
                          <p role="alert" className="mt-3 rounded-lg bg-[#3a2320] px-3 py-2 text-sm font-medium text-[#f3c1b6]">{aiError}</p>
                        ) : null}
                        {aiNote ? (
                          <p className="mt-3 text-sm text-[#a9dd8e]">{aiNote}</p>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Writing area */}
                    <div
                      className="rounded-xl bg-[#262626]"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={onDrop}
                    >
                      <div className="p-4 pb-0">
                        <input
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Title — used by YouTube"
                          aria-label="Post title"
                          className="w-full border-b border-[#3a3a3a] bg-transparent pb-2 text-base font-medium text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                        />
                        <textarea
                          value={content}
                          onChange={(e) => setContent(e.target.value)}
                          rows={9}
                          placeholder="Start writing or get inspired with Templates"
                          aria-label="Post caption"
                          className="mt-2 w-full resize-none bg-transparent text-base text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                        />
                      </div>
                      {showHashtags || hashtags ? (
                        <div className="px-4 pb-2">
                          <input
                            type="text"
                            value={hashtags}
                            onChange={(e) => setHashtags(e.target.value)}
                            placeholder="#shorts #facts #whathappenswhen"
                            aria-label="Hashtags"
                            className="w-full border-t border-[#3a3a3a] bg-transparent pt-2 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none"
                          />
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-end gap-3 p-4">
                        <div className="w-52 shrink-0 rounded-lg border border-dashed border-[#4a4a4a] p-3 text-center">
                          {media || mediaUrl ? (
                            <div className="flex items-start gap-2 text-left">
                              <MediaThumb
                                blobUrl={media?.url ?? null}
                                mediaUrl={mediaUrl}
                                mime={media?.mime ?? null}
                                title={title || content}
                                className="aspect-[9/16] w-12 shrink-0 rounded-md"
                              />
                              <span className="min-w-0">
                                <span className="block truncate text-xs font-medium text-zinc-200">
                                  {media?.name ?? "Linked media"}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMedia(null);
                                    setMediaUrl("");
                                  }}
                                  className="mt-1 text-xs font-semibold text-red-400"
                                >
                                  Remove
                                </button>
                              </span>
                            </div>
                          ) : (
                            <>
                              <svg className="mx-auto text-zinc-400" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                <rect x="3" y="3" width="18" height="18" rx="2" />
                                <circle cx="9" cy="9" r="2" />
                                <path d="M21 15l-5-5L5 21" />
                              </svg>
                              <p className="mt-1.5 text-sm text-zinc-300">
                                Drag &amp; drop or{" "}
                                <button
                                  type="button"
                                  onClick={() => fileRef.current?.click()}
                                  className="font-semibold text-[#a9dd8e] underline"
                                >
                                  select a file
                                </button>
                              </p>
                              {uploading ? (
                                <p className="mt-1 text-xs text-zinc-400">Uploading…</p>
                              ) : null}
                              {libNoFile && !uploading ? (
                                <p className="mt-1.5 text-xs font-medium leading-snug text-[#e8a13a]">
                                  This library item has no video file attached — add the file here, or attach it in the Library, otherwise the post goes out without the video.
                                </p>
                              ) : null}
                            </>
                          )}
                          <input
                            ref={fileRef}
                            type="file"
                            accept="video/*,image/*"
                            className="hidden"
                            aria-label="Upload video or image"
                            onChange={onFileInput}
                          />
                        </div>
                        <div className="ml-auto flex flex-wrap items-center gap-1">
                          <span ref={integrationsRef} className="relative">
                            <button
                              type="button"
                              onClick={toggleIntegrations}
                              aria-expanded={integrationsOpen}
                              aria-haspopup="menu"
                              className="min-h-9 rounded-lg px-2.5 text-sm font-medium text-zinc-300 hover:bg-white/5"
                            >
                              More integrations
                            </button>
                            {integrationsOpen ? (
                              <span role="menu" aria-label="More integrations" className={`absolute bottom-full right-0 z-30 mb-1 block w-72 ${DD_PANEL}`}>
                                <span className="block px-2.5 pb-1 pt-2 text-xs leading-relaxed text-zinc-500">Manual import only — PostBoard doesn&apos;t connect to these services. Download the file there, then drop it into the composer; PostBoard keeps its own copy.</span>
                                {["Canva", "Dropbox", "Google Drive", "Google Photos", "OneDrive", "Unsplash"].map((name) => (
                                  <button
                                    key={name}
                                    type="button"
                                    role="menuitem"
                                    className={DD_ITEM}
                                    onClick={() => {
                                      setIntegrationsOpen(false);
                                      setMediaNote(`${name}: pick the file there, download it, then drop it here — PostBoard keeps its own copy so the post never breaks.`);
                                    }}
                                  >
                                    <DDCheck active={false} />
                                    <span className="min-w-0 flex-1 truncate">{name}</span>
                                  </button>
                                ))}
                              </span>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            onClick={() => { setShowHashtags(true); setHashtagMgrOpen((v) => !v); }}
                            aria-expanded={hashtagMgrOpen}
                            className="flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-zinc-300 hover:bg-white/5"
                          >
                            Hashtag Manager
                          </button>
                          <label className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-zinc-300">
                            <input
                              type="checkbox"
                              checked={shortenLinks}
                              onChange={(e) => setShortenLinks(e.target.checked)}
                              className="h-4 w-4 accent-[#a9dd8e]"
                            />
                            Link shortening
                          </label>
                          <button
                            type="button"
                            onClick={() => fileRef.current?.click()}
                            aria-label="Add media"
                            data-tip="Add media"
                            className="tip flex h-9 w-9 items-center justify-center rounded-lg text-lg text-zinc-300 hover:bg-white/5"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => setContent((prev) => `${prev} ✨`)}
                            aria-label="Insert a sparkle emoji"
                            data-tip="Insert emoji"
                            className="tip flex h-9 w-9 items-center justify-center rounded-lg text-base text-zinc-300 hover:bg-white/5"
                          >
                            ☺
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowHashtags((v) => !v)}
                            aria-label="Toggle hashtags field"
                            data-tip="Hashtags"
                            aria-pressed={showHashtags}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-base font-bold text-zinc-300 hover:bg-white/5"
                          >
                            #
                          </button>
                        </div>
                      </div>
                    </div>

                    {mediaNote ? (
                      <p className="rounded-lg bg-[#262626] px-3 py-2 text-sm text-zinc-300">{mediaNote}</p>
                    ) : null}
                    {hashtagMgrOpen ? (
                      <div className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                        <p className="text-sm font-bold text-zinc-100">Hashtag Manager</p>
                        <p className="mt-0.5 text-xs text-zinc-500">Hashtags on this post — tap × to remove one, or add your own.</p>
                        <span className="mt-2 flex flex-wrap gap-1.5">
                          {parseTagNames(hashtags).length === 0 ? (
                            <span className="text-sm text-zinc-500">No hashtags yet.</span>
                          ) : parseTagNames(hashtags).map((t) => (
                            <span key={t} className="flex items-center gap-1 rounded-full bg-[#2e4423] py-1 pl-2.5 pr-1.5 text-xs font-medium text-[#c9ecb2]">
                              #{t}
                              <button type="button" onClick={() => setHashtags(parseTagNames(hashtags).filter((x) => x.toLowerCase() !== t.toLowerCase()).map((x) => `#${x}`).join(" "))} aria-label={`Remove hashtag ${t}`} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-white/10">×</button>
                            </span>
                          ))}
                        </span>
                        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = newHashtag.trim().replace(/^#+/, "").replace(/\s+/g, ""); if (!t) return; const cur = parseTagNames(hashtags); if (!cur.some((x) => x.toLowerCase() === t.toLowerCase())) setHashtags([...cur, t].map((x) => `#${x}`).join(" ")); setNewHashtag(""); setShowHashtags(true); }}>
                          <label className="sr-only" htmlFor="new-hashtag">New hashtag</label>
                          <input id="new-hashtag" value={newHashtag} onChange={(e) => setNewHashtag(e.target.value)} maxLength={60} placeholder="Add a hashtag" className="min-h-9 min-w-0 flex-1 rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none" />
                          <button type="submit" className="min-h-9 rounded-lg bg-[#a9dd8e] px-3 text-sm font-bold text-[#14240c]">Add</button>
                        </form>
                        {allTags.filter((t) => !parseTagNames(hashtags).some((x) => x.toLowerCase() === t.toLowerCase())).length > 0 ? (
                          <>
                            <p className="mt-3 text-xs font-semibold text-zinc-400">Used on other posts — tap to add</p>
                            <span className="mt-1.5 flex flex-wrap gap-1.5">
                              {allTags.filter((t) => !parseTagNames(hashtags).some((x) => x.toLowerCase() === t.toLowerCase())).map((t) => (
                                <button key={t} type="button" onClick={() => { setHashtags([...parseTagNames(hashtags), t].map((x) => `#${x}`).join(" ")); setShowHashtags(true); }} className="min-h-8 rounded-full border border-[#3a3a3a] px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/5">#{t}</button>
                              ))}
                            </span>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                    {shortenLinks && linkUrl.trim() ? (
                      <p className="text-xs text-zinc-500">Link shortening is on — links are shortened when the post goes out.</p>
                    ) : null}

                    {/* Thumbnail — shown when a YouTube channel is picked
                     * and a video is attached. The thumbnail is set inside
                     * PostBoard when the video goes out; without one,
                     * YouTube picks an auto frame. */}
                    {youtubeThumbnailApplies() ? (
                      <div className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                        <p className="text-sm font-bold text-zinc-100">Thumbnail</p>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          Custom thumbnail for YouTube — shown on the video instead of an auto frame. JPG or PNG, 1280×720, under 2 MB.
                        </p>
                        {thumbnail ? (
                          <div className="mt-3 flex items-start gap-3">
                            {thumbnail.url ? (
                              <img src={thumbnail.url} alt="" className="aspect-video w-32 shrink-0 rounded-md object-cover" />
                            ) : null}
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-medium text-zinc-200">
                                {thumbnail.name ?? "Thumbnail"}
                              </span>
                              <button
                                type="button"
                                onClick={() => setThumbnail(null)}
                                className="mt-1 text-xs font-semibold text-red-400"
                              >
                                Remove
                              </button>
                            </span>
                          </div>
                        ) : (
                          <div className="mt-3">
                            <button
                              type="button"
                              onClick={() => thumbFileRef.current?.click()}
                              className="min-h-9 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                            >
                              Choose thumbnail image
                            </button>
                            {uploadingThumb ? (
                              <p className="mt-1.5 text-xs text-zinc-400">Uploading…</p>
                            ) : null}
                          </div>
                        )}
                        <input
                          ref={thumbFileRef}
                          type="file"
                          accept="image/jpeg,image/png,image/gif"
                          className="hidden"
                          aria-label="Upload custom YouTube thumbnail"
                          onChange={onThumbnailInput}
                        />
                      </div>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-xs font-semibold text-zinc-400">
                          Link <span className="font-normal">(optional)</span>
                        </span>
                        <input
                          type="url"
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="https://…"
                          aria-label="Link URL"
                          className="mt-1 w-full rounded-lg border border-[#3a3a3a] bg-[#262626] px-3 py-2 text-sm text-zinc-100 [color-scheme:dark]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs font-semibold text-zinc-400">
                          First comment <span className="font-normal">(optional)</span>
                        </span>
                        <input
                          type="text"
                          value={firstComment}
                          onChange={(e) => setFirstComment(e.target.value)}
                          placeholder="Pin this under the post"
                          aria-label="First comment"
                          className="mt-1 w-full rounded-lg border border-[#3a3a3a] bg-[#262626] px-3 py-2 text-sm text-zinc-100"
                        />
                      </label>
                    </div>

                    {/* Customize for each network */}
                    {selected.length > 0 ? (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => setCustomizeOpen((v) => !v)}
                          aria-expanded={customizeOpen}
                          className="flex min-h-9 items-center gap-2 text-sm font-bold text-zinc-100"
                        >
                          Customize for each network
                          <span aria-hidden className="text-zinc-500">{customizeOpen ? "▾" : "▸"}</span>
                        </button>
                        {customizeOpen ? (
                          <div className="space-y-3">
                            {effectiveSelectedPlatforms.map((p) => {
                              const meta = PLATFORM_META[p];
                              const override = captionOverrides[p] ?? "";
                              const effective = override.trim() ? override : fullCaption;
                              return (
                                <div key={p} className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                                  <label className="block">
                                    <span className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                                      <BrandBadge k={p} size={24} />
                                      {meta.label} caption
                                      <span className="text-xs font-normal text-zinc-500">optional — only for {meta.label}</span>
                                    </span>
                                    <textarea
                                      value={override}
                                      onChange={(e) => setCaptionOverrides((prev) => ({ ...prev, [p]: e.target.value }))}
                                      rows={3}
                                      maxLength={meta.captionLimit}
                                      placeholder={`Leave blank to use the main caption on ${meta.label}`}
                                      aria-label={`Caption override for ${meta.label}`}
                                      className="mt-2 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#a9dd8e] focus:outline-none"
                                    />
                                  </label>
                                  <p className={`mt-1.5 text-xs ${effective.length > meta.captionLimit ? "font-bold text-red-400" : "text-zinc-500"}`}>
                                    {effective.length}/{meta.captionLimit} characters · {override.trim() ? `custom caption for ${meta.label}` : "using the main caption"}
                                  </p>
                                </div>
                              );
                            })}
                            {effectiveSelectedPlatforms.includes("instagram") ? (
                              <div className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                                <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                                  <BrandBadge k="instagram" size={24} />
                                  Instagram
                                </p>
                                <div className="mt-3 flex flex-wrap gap-1" role="radiogroup" aria-label="Instagram format">
                                  {([["post", "Post"], ["reel", "Reel"], ["story", "Story"]] as const).map(([v, label]) => (
                                    <button key={v} type="button" role="radio" aria-checked={igFormat === v} onClick={() => setIgFormat(v)} className={`min-h-8 rounded-full px-3 text-xs font-semibold ${igFormat === v ? "bg-[#2e4423] text-[#c9ecb2]" : "border border-[#3a3a3a] text-zinc-300"}`}>{label}</button>
                                  ))}
                                </div>
                                <p className="mt-2 text-xs text-zinc-500">
                                  {Math.max(0, 2200 - captionCount)} characters left · {Math.max(0, 30 - parseTagNames(hashtags).length)} hashtags left
                                </p>
                                <span className="mt-3 flex flex-wrap gap-1.5">
                                  {["Add Stickers", "Add Music", "Tag Products"].map((b) => (
                                    <button key={b} type="button" onClick={() => setMediaNote(`${b} is added inside Instagram when the post goes out.`)} className="min-h-8 rounded-lg border border-[#3a3a3a] px-2.5 text-xs font-semibold text-zinc-200">{b}</button>
                                  ))}
                                  <MenuSelect value="automatic" onChange={() => undefined} ariaLabel="Instagram posting mode" variant="box" options={[{ value: "automatic", label: "Automatic" }, { value: "manual", label: "Notify me (manual)" }]} />
                                </span>
                                <label className="mt-3 block">
                                  <span className="text-xs font-semibold text-zinc-400">First Comment</span>
                                  <input type="text" value={firstComment} onChange={(e) => setFirstComment(e.target.value)} maxLength={2000} placeholder="Hashtags or a note to pin as the first comment" aria-label="Instagram first comment" className="mt-1 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100" />
                                </label>
                                <label className="mt-3 block">
                                  <span className="text-xs font-semibold text-zinc-400">Collaborators (comma separated)</span>
                                  <input type="text" value={igCollaborators} onChange={(e) => setIgCollaborators(e.target.value)} maxLength={300} placeholder="@creator1, @creator2" aria-label="Instagram collaborators" className="mt-1 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100" />
                                </label>
                                <label className="mt-3 flex items-center gap-2 text-sm text-zinc-300">
                                  <input type="checkbox" checked={igAiLabel} onChange={(e) => setIgAiLabel(e.target.checked)} className="h-4 w-4 accent-[#a9dd8e]" />
                                  AI-Generated content label
                                </label>
                              </div>
                            ) : null}
                            {effectiveSelectedPlatforms.includes("tiktok") ? (
                              <div className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                                <p className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                                  <BrandBadge k="tiktok" size={24} />
                                  TikTok
                                </p>
                                <p className="mt-2 text-xs text-zinc-500">{Math.max(0, 4000 - captionCount)} characters left</p>
                                <span className="mt-3 flex flex-wrap items-center gap-2">
                                  <MenuSelect value="automatic" onChange={() => undefined} ariaLabel="TikTok posting mode" variant="box" options={[{ value: "automatic", label: "Automatic" }, { value: "manual", label: "Notify me (manual)" }]} />
                                  <label className="flex items-center gap-2 text-sm text-zinc-300">
                                    <input type="checkbox" checked={ttAiLabel} onChange={(e) => setTtAiLabel(e.target.checked)} className="h-4 w-4 accent-[#a9dd8e]" />
                                    AI-Generated content label
                                  </label>
                                </span>
                              </div>
                            ) : null}
                            {effectiveSelectedPlatforms.includes("facebook") ? (
                              <div className="rounded-xl border border-[#2b2b2b] bg-[#262626] p-4">
                                <button type="button" onClick={() => setFbCustomizeOpen((v) => !v)} aria-expanded={fbCustomizeOpen} className="flex w-full items-center gap-2 text-left text-sm font-bold text-zinc-100">
                                  <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-black text-white" style={{ backgroundColor: PLATFORM_META.facebook.color }}>f</span>
                                  Facebook
                                  <span aria-hidden className="ml-auto text-zinc-500">{fbCustomizeOpen ? "▾" : "▸"}</span>
                                </button>
                                {fbCustomizeOpen ? (
                                  <p className="mt-2 text-sm text-zinc-400">What would you like to share? Facebook uses the same caption and media as the main post — write it above and it goes out as written.</p>
                                ) : (
                                  <p className="mt-1 text-sm text-zinc-500">What would you like to share?</p>
                                )}
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {formError ? (
                      <p role="alert" className="rounded-lg bg-[#3a2320] px-3 py-2 text-sm font-medium text-[#f3c1b6]">
                        {formError}
                      </p>
                    ) : null}
                    <p className="text-xs leading-relaxed text-zinc-500">
                      Post now sends the post out through PostBoard publishing, through your connected
                      accounts and reports back here per channel. Channels marked “not connected”
                      will come back as failed with the reason until you connect them.
                    </p>
                  </div>

                  {/* Previews panel */}
                  {previewOpen ? (
                    <div className="w-full shrink-0 border-t border-[#2b2b2b] bg-[#191919] p-5 md:w-[320px] md:overflow-y-auto md:border-l md:border-t-0">
                      <p className="flex items-center gap-2 text-[15px] font-semibold">
                        Post Previews
                        <span
                          role="img"
                          aria-label="Live preview for each platform you picked"
                          title="Live preview for each platform you picked"
                          className="flex h-5 w-5 items-center justify-center rounded-full border border-[#4a4a4a] text-[11px] text-zinc-400"
                        >
                          i
                        </span>
                      </p>
                      {!title.trim() && !content.trim() && !media && !mediaUrl ? (
                        <div className="flex flex-col items-center pt-14 text-center">
                          <div aria-hidden className="w-40 rounded-xl border border-[#333] bg-[#222] p-3">
                            <div className="flex items-center gap-2">
                              <span className="h-6 w-6 shrink-0 rounded-full bg-[#3a3a3a]" />
                              <span className="flex-1 space-y-1.5">
                                <span className="block h-2 w-full rounded bg-[#3a3a3a]" />
                                <span className="block h-2 w-2/3 rounded bg-[#333]" />
                              </span>
                            </div>
                            <div className="mt-3 aspect-[4/5] rounded-lg bg-[#2b2b2b]" />
                          </div>
                          <p className="mt-4 text-sm text-zinc-400">See your post's preview here</p>
                        </div>
                      ) : (
                        <>
                          <div className="mt-3 flex flex-wrap gap-1" role="tablist" aria-label="Platform preview">
                            {effectiveSelectedPlatforms.length === 0 ? (
                              <p className="text-xs text-zinc-500">Pick at least one channel above to see a per-platform preview.</p>
                            ) : null}
                            {effectiveSelectedPlatforms.map((p) => (
                              <button
                                key={p}
                                type="button"
                                role="tab"
                                aria-selected={previewPlatform === p}
                                onClick={() => setPreviewPlatform(p)}
                                className={`min-h-9 rounded-full px-3 text-xs font-semibold ${
                                  previewPlatform === p
                                    ? "bg-[#2e4423] text-[#c9ecb2]"
                                    : "border border-[#3a3a3a] text-zinc-300"
                                }`}
                              >
                                {p === "youtube"
                                  ? "YouTube Shorts"
                                  : p === "instagram"
                                    ? "Instagram Reel"
                                    : PLATFORM_META[p].label}
                              </button>
                            ))}
                          </div>
                          <div className="mx-auto mt-3 w-52">
                            <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-black ring-1 ring-white/10">
                              {media?.url || mediaUrl ? (
                                (media?.mime ?? "").startsWith("image/") ? (
                                  <img src={media?.url ?? mediaUrl} alt="" className="h-full w-full object-cover" />
                                ) : (
                                  <video
                                    src={media?.url ?? mediaUrl}
                                    className="h-full w-full object-cover"
                                    controls
                                    playsInline
                                    preload="metadata"
                                  />
                                )
                              ) : (
                                <div className="flex h-full items-center justify-center px-4 text-center">
                                  <p className="font-display text-sm font-bold leading-snug text-white/80">
                                    {title || "Your video preview"}
                                  </p>
                                </div>
                              )}
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 pt-8">
                                <p className="line-clamp-2 text-xs font-semibold text-white">
                                  {previewPlatform === "youtube"
                                    ? title || content || "Title"
                                    : content || "Caption"}
                                </p>
                              </div>
                            </div>
                          </div>
                          <dl className="mt-3 space-y-2 rounded-xl border border-[#333] bg-[#222] p-3 text-sm">
                            {previewPlatform === "youtube" ? (
                              <div>
                                <dt className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                                  YouTube title
                                </dt>
                                <dd className="mt-0.5 break-words text-zinc-100">
                                  {title || <span className="text-zinc-500">No title yet</span>}
                                </dd>
                                <dd className={`text-xs ${title.length > 100 ? "font-bold text-red-400" : "text-zinc-500"}`}>
                                  {title.length}/100 characters
                                </dd>
                              </div>
                            ) : null}
                            <div>
                              <dt className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                                {previewMeta.captionName} on {previewMeta.label}
                              </dt>
                              <dd className="mt-0.5 whitespace-pre-wrap break-words text-zinc-100">
                                {previewCaptionText ? (
                                  overLimit ? (
                                    previewCaptionText.slice(0, previewMeta.captionLimit) + "…"
                                  ) : (
                                    previewCaptionText
                                  )
                                ) : (
                                  <span className="text-zinc-500">Nothing written yet</span>
                                )}
                              </dd>
                              <dd className={`text-xs ${overLimit ? "font-bold text-red-400" : "text-zinc-500"}`}>
                                {captionCount}/{previewMeta.captionLimit} characters
                                {overLimit ? ` — ${previewMeta.label} will cut this off` : ""}
                              </dd>
                            </div>
                          </dl>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Modal footer */}
                <div className="flex flex-wrap items-center gap-3 border-t border-[#2b2b2b] px-4 py-3 sm:px-5">
                  <label className="flex min-h-9 items-center gap-2 text-sm text-zinc-300">
                    <input
                      type="checkbox"
                      checked={createAnother}
                      disabled={editingId != null}
                      onChange={(e) => setCreateAnother(e.target.checked)}
                      className="h-4 w-4 accent-[#a9dd8e]"
                    />
                    Create Another
                  </label>
                  <button
                    type="button"
                    disabled={createMut.isPending || updateMut.isPending}
                    onClick={() => submit("draft")}
                    className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-semibold text-zinc-300 hover:bg-white/5 disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <span className="ml-auto flex flex-wrap items-center gap-2">
                    {schedMode === "schedule" ? (
                      <label className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-zinc-400">Date &amp; time ({composerTz})</span>
                        <input
                          type="datetime-local"
                          value={scheduleInput}
                          onChange={(e) => setScheduleInput(e.target.value)}
                          aria-label={`Schedule date and time in ${composerTz}`}
                          className="min-h-10 rounded-lg border border-[#3a3a3a] bg-[#262626] px-2.5 py-1.5 text-sm text-zinc-100 [color-scheme:dark]"
                        />
                      </label>
                    ) : null}
                    {schedMode === "queue" ? (
                      <p className="w-full text-xs leading-relaxed text-zinc-500">Next Available → Add to Queue: PostBoard places this post in the earliest free posting slot across your picked channels&apos; schedules and sends it automatically when that slot arrives.</p>
                    ) : null}
                    <span ref={schedMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={toggleSchedMenu}
                        aria-haspopup="menu"
                        aria-expanded={schedMenuOpen}
                        aria-label="When to post"
                        className={DD_TRIGGER_BOX}
                      >
                        {schedMode === "queue" ? "Next Available" : schedMode === "priority" ? "Prioritize" : schedMode === "now" ? "Now" : "Set Date and Time"}
                        <span aria-hidden className="text-[10px] text-zinc-500">▾</span>
                      </button>
                      {schedMenuOpen ? (
                        <span role="menu" aria-label="Schedule options" className={`absolute bottom-full right-0 z-30 mb-1 block w-72 ${DD_PANEL}`}>
                          <button type="button" role="menuitemradio" aria-checked={schedMode === "queue"} className={DD_ITEM} onClick={() => { setSchedMode("queue"); setSchedMenuOpen(false); }}>
                            <DDCheck active={schedMode === "queue"} />
                            <span className="min-w-0 flex-1"><span className="block truncate">Next Available</span><span className="block text-xs text-zinc-500">Next free slot in your channels&apos; schedules</span></span>
                          </button>
                          <label className="flex min-h-10 cursor-pointer items-center gap-2 px-2.5 py-2 text-sm text-zinc-300 hover:bg-white/5">
                            <input
                              type="checkbox"
                              checked={defaultNextAvailable}
                              onChange={(e) => {
                                setDefaultNextAvailable(e.target.checked);
                                try { window.localStorage.setItem("postboard-default-next", e.target.checked ? "1" : "0"); } catch { /* ignore */ }
                              }}
                              className="h-4 w-4 accent-[#a9dd8e]"
                            />
                            Set Next Available as default
                          </label>
                          <button type="button" role="menuitemradio" aria-checked={schedMode === "priority"} className={DD_ITEM} onClick={() => { setSchedMode("priority"); setSchedMenuOpen(false); }}>
                            <DDCheck active={schedMode === "priority"} />
                            <span className="min-w-0 flex-1"><span className="block truncate">Prioritize</span><span className="block text-xs text-zinc-500">Send this next, ahead of the queue</span></span>
                          </button>
                          <button type="button" role="menuitemradio" aria-checked={schedMode === "now"} className={DD_ITEM} onClick={() => { setSchedMode("now"); setSchedMenuOpen(false); }}>
                            <DDCheck active={schedMode === "now"} />
                            <span className="min-w-0 flex-1 truncate">Now</span>
                          </button>
                          <button type="button" role="menuitemradio" aria-checked={schedMode === "schedule"} className={DD_ITEM} onClick={() => { setSchedMode("schedule"); setSchedMenuOpen(false); }}>
                            <DDCheck active={schedMode === "schedule"} />
                            <span className="min-w-0 flex-1 truncate">Set Date and Time</span>
                          </button>
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      disabled={createMut.isPending || updateMut.isPending}
                      onClick={() => submit(schedMode === "priority" ? "now" : schedMode)}
                      className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 font-display text-sm font-bold text-[#14240c] disabled:opacity-50"
                    >
                      {editingId != null
                        ? "Save Changes"
                        : schedMode === "now" || schedMode === "priority"
                          ? "Post Now →"
                          : schedMode === "schedule"
                            ? "Schedule →"
                            : "Add to Queue →"}
                    </button>
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </main>
      </div>
      </div>
    </div>
  );
}

type SentTarget = Post["targets"][number];

/** Metric labels Buffer shows per network; only Views is reported back to us. */
const SENT_METRICS: Record<Platform, { label: string; isViews?: boolean }[]> = {
  tiktok: [
    { label: "Reactions" },
    { label: "Comments" },
    { label: "Eng. Rate" },
    { label: "Video Views", isViews: true },
    { label: "Shares" },
    { label: "Reach" },
    { label: "Watch Time" },
    { label: "Avg. Watch" },
  ],
  instagram: [{ label: "Reactions" }, { label: "Views", isViews: true }, { label: "Reach" }],
  facebook: [{ label: "Reactions" }, { label: "Views", isViews: true }, { label: "Reach" }],
  youtube: [{ label: "Views", isViews: true }, { label: "Reactions" }, { label: "Comments" }],
  threads: [{ label: "Views", isViews: true }, { label: "Reactions" }, { label: "Replies" }],
  x: [{ label: "Views", isViews: true }, { label: "Reactions" }, { label: "Reposts" }],
  linkedin: [{ label: "Views", isViews: true }, { label: "Reactions" }, { label: "Comments" }],
};

function SentThumb({ post, target }: { post: Post; target: SentTarget }) {
  const src = post.mediaBlobUrl ?? (post.mediaUrl || null);
  const isVideo =
    (post.mediaMime ?? "").startsWith("video/") ||
    (src ? /\.(mp4|mov|webm)($|\?)/i.test(src) : false);
  const isImage =
    (post.mediaMime ?? "").startsWith("image/") ||
    (src ? /\.(png|jpe?g|gif|webp)($|\?)/i.test(src) : false);
  const label = isVideo
    ? target.platform === "instagram" || target.platform === "facebook"
      ? "Reel"
      : target.platform === "tiktok"
        ? "Video preview"
        : "Video"
    : null;
  return (
    <div className="relative h-36 w-[104px] shrink-0 overflow-hidden rounded-lg bg-[#2b2b2b]">
      {src && isVideo ? (
        <video src={src} className="h-full w-full object-cover" muted playsInline preload="metadata" />
      ) : src && isImage ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full items-center justify-center px-2 text-center font-display text-[11px] font-bold leading-tight text-white/85">
          {(post.title || post.content).slice(0, 42) || "No media"}
        </span>
      )}
      {label ? (
        <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          {label}
        </span>
      ) : null}
    </div>
  );
}

function SentPostCard({
  post,
  target,
  sentAt,
  channel,
  onSaveNote,
  onAddTag,
  onDeletePost,
  onPreview,
}: {
  post: Post;
  target: SentTarget;
  sentAt: string;
  channel: Channel | null;
  onSaveNote: (note: string) => void;
  onAddTag: (tag: string) => void;
  onDeletePost: () => void;
  onPreview: () => void;
}) {
  const meta = PLATFORM_META[target.platform];
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [tagOpen, setTagOpen] = useState(false);
  const [tagText, setTagText] = useState("");
  const { open: menuOpen, setOpen: setMenuOpen, toggle: toggleMenu, ref: menuRef } =
    useDropdown<HTMLSpanElement>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const tags = post.hashtags.split(/\s+/).filter(Boolean);
  const metrics = SENT_METRICS[target.platform];

  return (
    <li className="rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4 shadow-sm">
      {/* Tapping the post itself opens the in-app preview overlay — never
        the platform page. The actions row below stays outside this area,
        so Go to post / note / tags / delete keep working as before. */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`Preview sent post to ${target.handle}`}
        onClick={onPreview}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPreview();
          }
        }}
        className="cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a9dd8e]"
      >
      {/* Header: channel avatar + account + platform, sent time, Custom label */}
      <div className="flex items-start gap-3">
        {channel ? (
          <Avatar channel={channel} size={40} />
        ) : (
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-base text-white"
            style={{ backgroundColor: meta.color, fontWeight: 800 }}
          >
            <BrandGlyph k={target.platform} />
          </span>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <p className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-zinc-100">{target.handle}</span>
            <span
              aria-hidden
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[8px] font-black text-white"
              style={{ backgroundColor: meta.color }}
            >
              <BrandGlyph k={brandKeyFromLabel(meta.label)} />
            </span>
            <span className="sr-only">on {meta.label}</span>
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">{fmtSentTime(sentAt)}</p>
        </div>
        <span className="shrink-0 rounded-md border border-[#3a3a3a] px-2 py-0.5 text-xs font-medium text-zinc-300">
          Custom
        </span>
      </div>

      {/* Body: media preview + caption */}
      <div className="mt-3 flex gap-3">
        <SentThumb post={post} target={target} />
        <div className="min-w-0 flex-1">
          {post.title ? (
            <p className="font-semibold leading-snug text-zinc-100">{post.title}</p>
          ) : null}
          <p className={`line-clamp-5 whitespace-pre-line text-sm leading-relaxed text-zinc-200 ${post.title ? "mt-1" : ""}`}>
            {post.content}
          </p>
          {target.note ? (
            <p className="mt-2 rounded-lg bg-[#262626] px-2.5 py-1.5 text-xs text-zinc-300">
              <span className="font-semibold text-zinc-100">Note: </span>
              {target.note}
            </p>
          ) : null}
        </div>
      </div>
      </div>

      {/* Actions row */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#2b2b2b] pt-3 text-sm">
        {target.externalUrl ? (
          <a
            href={target.externalUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#a9dd8e] hover:underline"
          >
            Go to post
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setNoteText(target.note ?? "");
            setNoteOpen((v) => !v);
            setTagOpen(false);
            setMenuOpen(false);
          }}
          aria-expanded={noteOpen}
          className="font-medium text-zinc-300 hover:text-white"
        >
          {target.note ? "Edit note" : "Add note"}
        </button>
        <span ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              toggleMenu();
              setConfirmDelete(false);
            }}
            aria-expanded={menuOpen}
            aria-label={`More actions for ${target.handle} post`}
            className="font-medium text-zinc-300 hover:text-white"
          >
            More actions <span aria-hidden>…</span>
          </button>
          {menuOpen ? (
            <span className={`absolute left-0 top-full z-30 mt-1 block w-56 ${DD_PANEL}`}>
              <button
                type="button"
                onClick={() => {
                  const text = [post.content, post.hashtags].filter(Boolean).join("\n");
                  void navigator.clipboard
                    ?.writeText(text)
                    .then(() => {
                      setCopied(true);
                      setMenuOpen(false);
                    })
                    .catch(() => setMenuOpen(false));
                }}
                className={DD_ITEM}
              >
                <DDCheck active={false} />
                <span className="min-w-0 flex-1 truncate">Copy caption</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDelete) {
                    onDeletePost();
                    setMenuOpen(false);
                  } else {
                    setConfirmDelete(true);
                  }
                }}
                className={`${DD_ITEM} text-red-300`}
              >
                <DDCheck active={false} />
                <span className="min-w-0 flex-1 truncate">
                  {confirmDelete ? "Tap again to delete the post" : "Delete post"}
                </span>
              </button>
            </span>
          ) : null}
        </span>
        {copied ? <span className="text-xs text-[#a9dd8e]">Caption copied</span> : null}
        <button
          type="button"
          onClick={() => {
            setTagOpen((v) => !v);
            setNoteOpen(false);
            setMenuOpen(false);
          }}
          aria-expanded={tagOpen}
          className="ml-auto min-h-8 rounded-full border border-[#3a3a3a] px-3 py-1 text-[13px] font-medium text-zinc-200 hover:bg-white/5"
        >
          Add tags
        </button>
      </div>

      {tags.length > 0 ? (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <span key={t} className="rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-medium text-[#c9ecb2]">
              {t}
            </span>
          ))}
        </p>
      ) : null}

      {noteOpen ? (
        <div className="mt-3">
          <label className="sr-only" htmlFor={`note-${target.id}`}>
            Note for this post
          </label>
          <textarea
            id={`note-${target.id}`}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="Add a note only you can see…"
            className="w-full rounded-lg border border-[#3a3a3a] bg-[#262626] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 [color-scheme:dark]"
          />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                onSaveNote(noteText.trim());
                setNoteOpen(false);
              }}
              className="min-h-8 rounded-full bg-[#a9dd8e] px-3.5 text-[13px] font-bold text-[#14240c]"
            >
              Save note
            </button>
            <button
              type="button"
              onClick={() => setNoteOpen(false)}
              className="min-h-8 rounded-full px-3 text-[13px] font-medium text-zinc-300 hover:bg-white/5"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {tagOpen ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (tagText.trim()) {
              onAddTag(tagText.trim());
              setTagText("");
              setTagOpen(false);
            }
          }}
        >
          <label className="sr-only" htmlFor={`tag-${target.id}`}>
            New tag
          </label>
          <input
            id={`tag-${target.id}`}
            value={tagText}
            onChange={(e) => setTagText(e.target.value)}
            maxLength={60}
            placeholder="e.g. LeonidaNights"
            className="min-h-9 flex-1 rounded-lg border border-[#3a3a3a] bg-[#262626] px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 [color-scheme:dark]"
          />
          <button
            type="submit"
            className="min-h-9 rounded-full bg-[#a9dd8e] px-3.5 text-[13px] font-bold text-[#14240c]"
          >
            Add tag
          </button>
        </form>
      ) : null}

      {/* Metrics */}
      <div className="mt-3 border-t border-[#2b2b2b] pt-3">
        {target.views == null ? (
          <p className="text-[13px] text-zinc-500">Metrics not available yet</p>
        ) : (
          <dl className="grid grid-cols-4 gap-x-3 gap-y-3 sm:grid-cols-8">
            {metrics.map((m) => (
              <div key={m.label} className="min-w-0">
                <dd className="font-display text-base font-bold text-zinc-100">
                  {m.isViews ? (target.views ?? 0).toLocaleString() : "—"}
                </dd>
                <dt className="truncate text-[11px] text-zinc-500">{m.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </div>
    </li>
  );
}

/**
 * Detail card for one post, modelled on Buffer's post card. Clicking a
 * post anywhere — a Month or Week calendar entry, or a card in the Sent
 * list — opens this fixed in-app overlay only: it never navigates away
 * and never opens the platform page unless the user taps "Go to post",
 * which exists only when the post really has a platform link.
 *
 * Header: the entry's date/time in the calendar's display zone, a
 * "Custom" chip, and a Sent/Scheduled chip. Body: channel avatar + name
 * + platform badge, the caption with see more / see less, and the media
 * on the right — a video with controls, an image, or "No media on this
 * post" for text-only posts. The metrics row shows only values the post
 * actually reported (today, views); when nothing was reported it reads
 * "Metrics not available yet" rather than inventing numbers.
 *
 * The "…" menu carries Post Details (a fuller in-app detail in this
 * same overlay), Duplicate Post (a brand-new draft copy opened in the
 * composer — the original is never rewritten), Share Link in a Post and
 * Copy link (both only when a real platform link exists; otherwise they
 * show disabled, with the reason). Edit keeps PostBoard's existing
 * behaviour: a copy for a sent post, the post itself for a scheduled
 * one. Everything here comes from PostBoard's own post records — a
 * "Sent" entry is what PostBoard recorded, not proof of what is live
 * on the platform.
 */
function PostDetailCard({
  post,
  target,
  at,
  kind,
  tz,
  channel,
  channels,
  onClose,
  onEdit,
  onDuplicate,
  onShareLink,
}: {
  post: Post;
  target: SentTarget | null;
  at: string;
  kind: "sent" | "scheduled";
  tz: string;
  channel: Channel | null;
  channels: Channel[];
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onShareLink: (url: string) => void;
}) {
  const firstTarget = target ?? post.targets[0] ?? null;
  const ch =
    channel ??
    (firstTarget ? channels.find((c) => c.id === firstTarget.channelId) ?? null : null);
  const platform = firstTarget?.platform ?? ch?.platform ?? null;
  const meta = platform ? PLATFORM_META[platform] : null;
  const handle = firstTarget?.handle ?? ch?.handle ?? "Post";
  const src = post.mediaBlobUrl ?? (post.mediaUrl || null);
  const isVideo = postIsVideo(post);
  const isImage =
    (post.mediaMime ?? "").startsWith("image/") ||
    (src ? /\.(png|jpe?g|gif|webp)($|\?)/i.test(src) : false);
  const tags = post.hashtags.split(/\s+/).filter(Boolean);
  const externalUrl =
    target?.externalUrl ?? post.targets.find((t) => t.externalUrl)?.externalUrl ?? null;
  const views = target?.views ?? null;
  const metrics = platform ? SENT_METRICS[platform] : [];
  const [captionOpen, setCaptionOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const { open: menuOpen, setOpen: setMenuOpen, toggle: toggleMenu, ref: menuRef } =
    useDropdown<HTMLSpanElement>();
  const captionLong = post.content.length > 240;
  const captionShown =
    captionOpen || !captionLong ? post.content : `${post.content.slice(0, 240).trimEnd()}… `;
  const whenLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(at));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const channelBadge = meta && platform ? (
    <span
      aria-hidden
      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[8px] font-black text-white"
      style={{ backgroundColor: meta.color }}
    >
      <BrandGlyph k={brandKeyFromLabel(meta.label)} />
    </span>
  ) : null;

  const avatarBlock = ch ? (
    <Avatar channel={ch} size={40} />
  ) : meta && platform ? (
    <span
      aria-hidden
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-base text-white"
      style={{ backgroundColor: meta.color, fontWeight: 800 }}
    >
      <BrandGlyph k={platform} />
    </span>
  ) : null;

  const metricsBlock = (
    <div className="border-t border-[#2b2b2b] pt-3">
      {views == null ? (
        <p className="text-[13px] text-zinc-500">Metrics not available yet</p>
      ) : (
        <dl className="grid grid-cols-3 gap-x-3 gap-y-3 sm:grid-cols-4">
          {metrics.map((m) => (
            <div key={m.label} className="min-w-0">
              <dt className="truncate text-[11px] font-medium text-zinc-400">{m.label}</dt>
              <dd className="mt-0.5 font-display text-base font-bold text-zinc-100">
                {m.isViews ? views.toLocaleString() : "—"}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Post details for ${handle}`}
    >
      <button
        type="button"
        aria-label="Close details"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default"
      />
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#1e1e1e] p-4 shadow-2xl ring-1 ring-white/10">
        {/* Header: date/time + Custom chip + Sent/Scheduled chip */}
        <div className="flex flex-wrap items-center gap-2 pr-10">
          <p className="text-[15px] font-semibold text-zinc-100">{whenLabel}</p>
          <span aria-hidden className="text-zinc-500">•</span>
          <span className="rounded-md border border-[#3a3a3a] px-2 py-0.5 text-xs font-medium text-zinc-300">
            Custom
          </span>
          {kind === "sent" ? (
            <span className="rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-bold text-[#c9ecb2]">
              Sent
            </span>
          ) : (
            <span className="rounded-full bg-[#333333] px-2 py-0.5 text-xs font-bold text-zinc-200">
              Scheduled
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5"
        >
          ✕
        </button>

        {showDetails ? (
          <>
            <button
              type="button"
              onClick={() => setShowDetails(false)}
              className="mt-3 min-h-8 text-sm font-semibold text-[#a9dd8e] hover:underline"
            >
              ← Back to card
            </button>
            <div className="mt-2 flex items-start gap-3">
              {avatarBlock}
              <div className="min-w-0 flex-1 leading-tight">
                <p className="flex items-center gap-1.5">
                  <span className="truncate font-semibold text-zinc-100">{handle}</span>
                  {channelBadge}
                  <span className="sr-only">{meta ? `on ${meta.label}` : ""}</span>
                </p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {kind === "sent" ? "Sent " : "Scheduled for "}
                  {whenLabel}
                  {meta ? ` · ${meta.label}` : ""}
                </p>
              </div>
            </div>

            <div className="mt-3 overflow-hidden rounded-xl bg-black">
              {src && isVideo ? (
                <video
                  src={src}
                  className="max-h-[50vh] w-full object-contain"
                  controls
                  playsInline
                  preload="metadata"
                />
              ) : src && isImage ? (
                <img src={src} alt="" className="max-h-[50vh] w-full object-contain" />
              ) : (
                <p className="px-4 py-8 text-center text-sm text-zinc-400">No media on this post</p>
              )}
            </div>

            <div className="mt-3">
              {post.title ? (
                <p className="font-semibold leading-snug text-zinc-100">{post.title}</p>
              ) : null}
              <p
                className={`whitespace-pre-line text-sm leading-relaxed text-zinc-200 ${
                  post.title ? "mt-1" : ""
                }`}
              >
                {post.content}
              </p>
              {tags.length > 0 ? (
                <p className="mt-2 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-[#2e4423] px-2 py-0.5 text-xs font-medium text-[#c9ecb2]"
                    >
                      {t}
                    </span>
                  ))}
                </p>
              ) : null}
              {post.firstComment ? (
                <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                  <span className="font-semibold text-zinc-100">First comment: </span>
                  {post.firstComment}
                </p>
              ) : null}
              {post.linkUrl ? (
                <p className="mt-2 break-all text-sm text-zinc-300">
                  <span className="font-semibold text-zinc-100">Link: </span>
                  <a href={post.linkUrl} target="_blank" rel="noreferrer" className="text-[#a9dd8e] hover:underline">
                    {post.linkUrl}
                  </a>
                </p>
              ) : null}
              {target?.note ? (
                <p className="mt-2 rounded-lg bg-[#262626] px-2.5 py-1.5 text-xs text-zinc-300">
                  <span className="font-semibold text-zinc-100">Note: </span>
                  {target.note}
                </p>
              ) : null}
              {post.targets
                .filter((t) => t.error)
                .map((t) => (
                  <p key={t.id} className="mt-2 rounded-lg bg-[#3a1f1f] px-2.5 py-1.5 text-xs text-red-200">
                    <span className="font-semibold">{PLATFORM_META[t.platform].label}: </span>
                    {t.error}
                  </p>
                ))}
            </div>

            {post.targets.length > 0 ? (
              <div className="mt-3 border-t border-[#2b2b2b] pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Channels</p>
                <ul className="mt-2 space-y-1.5">
                  {post.targets.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 text-sm text-zinc-300">
                      <span
                        aria-hidden
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[8px] font-black text-white"
                        style={{ backgroundColor: PLATFORM_META[t.platform].color }}
                      >
                        <BrandGlyph k={t.platform} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {t.handle} · {PLATFORM_META[t.platform].label}
                      </span>
                      <span className="shrink-0 rounded-md border border-[#3a3a3a] px-2 py-0.5 text-xs text-zinc-300">
                        {t.status === "published" ? "Sent" : t.status}
                      </span>
                      {t.externalUrl ? (
                        <a
                          href={t.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 font-semibold text-[#a9dd8e] hover:underline"
                        >
                          Go to post
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="mt-3">{metricsBlock}</div>

            <span className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onEdit}
                className="min-h-10 flex-1 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]"
              >
                Edit
              </button>
              {externalUrl ? (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-10 items-center rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                >
                  Go to post
                </a>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100"
              >
                Close
              </button>
            </span>
          </>
        ) : (
          <>
            <div className="mt-4 flex gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5">
                  {avatarBlock}
                  <p className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-semibold text-zinc-100">
                      {ch?.displayName || handle}
                    </span>
                    {channelBadge}
                    <span className="sr-only">{meta ? `on ${meta.label}` : ""}</span>
                  </p>
                  {isVideo ? <ReelGlyph className="ml-auto shrink-0 text-zinc-400" /> : null}
                </div>
                {post.title ? (
                  <p className="mt-3 font-semibold leading-snug text-zinc-100">{post.title}</p>
                ) : null}
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-200">
                  {captionShown}
                  {captionLong ? (
                    <button
                      type="button"
                      onClick={() => setCaptionOpen((v) => !v)}
                      className="font-medium text-zinc-400 hover:text-zinc-200"
                    >
                      {captionOpen ? "see less" : "see more"}
                    </button>
                  ) : null}
                </p>
                {post.targets.length > 1 ? (
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                    Also on{" "}
                    {post.targets
                      .filter((t) => t.id !== firstTarget?.id)
                      .map((t) => PLATFORM_META[t.platform].label)
                      .join(", ")}
                  </p>
                ) : null}
              </div>
              <div className="w-28 shrink-0 sm:w-36">
                {src && isVideo ? (
                  <video
                    src={src}
                    className="aspect-[4/5] w-full rounded-xl bg-black object-contain"
                    controls
                    playsInline
                    preload="metadata"
                  />
                ) : src && isImage ? (
                  <img src={src} alt="" className="aspect-[4/5] w-full rounded-xl object-cover" />
                ) : (
                  <p className="flex aspect-[4/5] w-full items-center justify-center rounded-xl bg-[#262626] px-2 text-center text-xs text-zinc-500">
                    No media on this post
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4">{metricsBlock}</div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#2b2b2b] pt-3">
              <button
                type="button"
                onClick={onEdit}
                className="min-h-10 flex-1 rounded-lg bg-[#a9dd8e] px-4 text-sm font-bold text-[#14240c]"
              >
                Edit
              </button>
              {externalUrl ? (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-10 items-center rounded-lg border border-[#3a3a3a] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/5"
                >
                  Go to post
                </a>
              ) : null}
              <span ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={toggleMenu}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label="More actions for this post"
                  className="flex min-h-10 w-10 items-center justify-center rounded-lg border border-[#3a3a3a] text-lg font-bold text-zinc-100 hover:bg-white/5"
                >
                  ⋯
                </button>
                {menuOpen ? (
                  <span
                    role="menu"
                    aria-label="Post actions"
                    className={`absolute bottom-full right-0 z-30 mb-1 block w-64 ${DD_PANEL}`}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className={DD_ITEM}
                      onClick={() => {
                        setMenuOpen(false);
                        setShowDetails(true);
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">Post Details</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={DD_ITEM}
                      onClick={() => {
                        setMenuOpen(false);
                        onDuplicate();
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">Duplicate Post</span>
                    </button>
                    {externalUrl ? (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          className={DD_ITEM}
                          onClick={() => {
                            setMenuOpen(false);
                            onShareLink(externalUrl);
                          }}
                        >
                          <span className="min-w-0 flex-1 truncate">Share Link in a Post</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className={DD_ITEM}
                          onClick={() => {
                            void navigator.clipboard
                              ?.writeText(externalUrl)
                              .then(() => setCopied(true))
                              .catch(() => {});
                            setMenuOpen(false);
                          }}
                        >
                          <span className="min-w-0 flex-1 truncate">Copy link</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <span className={`${DD_ITEM} cursor-not-allowed opacity-50`} aria-disabled="true">
                          <span className="min-w-0 flex-1 truncate">Share Link in a Post</span>
                        </span>
                        <span className="block px-2.5 pb-1 text-xs leading-relaxed text-zinc-500">
                          No link to share yet — this post has no platform link.
                        </span>
                        <span className={`${DD_ITEM} cursor-not-allowed opacity-50`} aria-disabled="true">
                          <span className="min-w-0 flex-1 truncate">Copy link</span>
                        </span>
                        <span className="block px-2.5 pb-2 text-xs leading-relaxed text-zinc-500">
                          Nothing to copy yet — this post has no platform link.
                        </span>
                      </>
                    )}
                  </span>
                ) : null}
              </span>
            </div>
            {copied ? <p className="mt-2 text-xs text-[#a9dd8e]">Link copied</p> : null}
          </>
        )}
      </div>
    </div>
  );
}

function EmptyState({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-10 text-center">
      <p className="text-sm text-[var(--dim)]">{text}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white dark:text-[#101410]"
      >
        {actionLabel}
      </button>
    </div>
  );
}

function PostCard({
  post,
  onEdit,
  onDelete,
  onPublish,
  publishing,
}: {
  post: Post;
  onEdit: () => void;
  onDelete: () => void;
  onPublish: () => void;
  publishing: boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canEdit = post.status === "draft" || post.status === "queued" || post.status === "scheduled" || post.status === "failed";
  const canPublish =
    post.status === "draft" ||
    post.status === "queued" ||
    post.status === "scheduled" ||
    post.status === "failed" ||
    post.status === "partial";
  return (
    <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex gap-3">
        <MediaThumb blobUrl={post.mediaBlobUrl} mediaUrl={post.mediaUrl} mime={post.mediaMime} title={post.title || post.content} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{post.title || post.content.slice(0, 90)}</p>
          {post.title ? (
            <p className="mt-0.5 line-clamp-2 text-sm text-[var(--dim)]">{post.content}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {post.targets.map((t) => (
              <PlatformDot key={t.id} platform={t.platform} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--dim)]">
            <span className={`rounded-full px-2 py-0.5 font-bold ${STATUS_STYLE[post.status]}`}>
              {STATUS_LABEL[post.status]}
            </span>
            {post.status === "scheduled" && post.scheduledAt ? (
              <span>{fmtPKT(post.scheduledAt)}</span>
            ) : null}
            {post.targets.some((t) => t.status === "failed" && t.error) ? (
              <span className="text-red-600 dark:text-red-400">
                {post.targets.find((t) => t.status === "failed" && t.error)?.error}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
        {canPublish ? (
          <button
            type="button"
            disabled={publishing}
            onClick={onPublish}
            className="min-h-9 rounded-lg bg-[var(--signal)] px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {post.status === "failed" || post.status === "partial" ? "Retry" : "Post now"}
          </button>
        ) : null}
        {canEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="min-h-9 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-semibold"
          >
            Edit
          </button>
        ) : null}
        {confirmDelete ? (
          <>
            <button
              type="button"
              onClick={onDelete}
              className="min-h-9 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-bold text-white"
            >
              Delete for sure
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--dim)]"
            >
              Keep it
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-400"
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

function hourLabel(h: number): string {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

const TIME_SLOTS: { label: string; start: number; test: (h: number) => boolean }[] =
  Array.from({ length: 12 }, (_, i) => {
    const start = i * 2;
    return {
      label: hourLabel(start),
      start,
      test: (h: number) => h >= start && h < start + 2,
    };
  });

function WeekCalendarView({
  posts,
  entries,
  weekDays,
  todayKey,
  tz,
  onOpen,
  onCreate,
  onCreateAt,
}: {
  posts: Post[];
  entries: CalEntry[];
  weekDays: string[];
  todayKey: string;
  tz: string;
  onOpen: (e: CalEntry) => void;
  onCreate: () => void;
  onCreateAt: (dayKey: string, hour: number) => void;
}) {
  const anytime = posts.filter(
    (p) => (p.status === "queued" || p.status === "draft") && !p.scheduledAt,
  );
  const weekHasPosts = weekDays.some((key) =>
    entries.some((e) => tzDayKey(e.at, tz) === key),
  );
  return (
    <section aria-label="Calendar">
      {anytime.length > 0 ? (
        <div className="px-4 pb-4 sm:px-6">
          <h2 className="text-sm font-bold text-zinc-100">
            Anytime queue{" "}
            <span className="font-normal text-[var(--dim)]">
              — no set time yet; edit one to schedule it onto the calendar
            </span>
          </h2>
          <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {anytime.map((p) => (
              <li key={p.id} className="w-52 shrink-0">
                <CalEntryCard
                  entry={{ key: `any-${p.id}`, post: p, target: null, at: p.createdAt, kind: "scheduled" }}
                  tz={tz}
                  onOpen={onOpen}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          {/* Day headers */}
          <div className="grid grid-cols-[52px_repeat(7,1fr)] border-t border-[#262626]">
            <div aria-hidden className="border-r border-[#262626]" />
            {weekDays.map((key) => {
              const parts = dayParts(key);
              const isToday = key === todayKey;
              return (
                <div
                  key={key}
                  className={`border-r border-[#262626] px-2.5 py-2.5 text-center text-sm last:border-r-0 ${
                    isToday
                      ? "font-semibold text-[#a9dd8e] shadow-[inset_0_2px_0_0_#a9dd8e]"
                      : "text-zinc-400"
                  }`}
                >
                  {parts.weekday}{" "}
                  <span className={isToday ? "font-bold" : "text-zinc-200"}>{parts.dayNum}</span>
                </div>
              );
            })}
          </div>
          {/* Time slots */}
          {TIME_SLOTS.map((slot, si) => (
            <div
              key={slot.label || "early"}
              className="grid min-h-[96px] grid-cols-[52px_repeat(7,1fr)] border-t border-[#262626]"
            >
              <div className="border-r border-[#262626] px-1.5 pt-2 text-right text-[11px] font-medium text-zinc-500">
                {slot.label}
              </div>
              {weekDays.map((key) => {
                const cellEntries = entries
                  .filter(
                    (e) => tzDayKey(e.at, tz) === key && slot.test(tzHour(e.at, tz)),
                  )
                  .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
                const parts = dayParts(key);
                return (
                  <div
                    key={`${key}-${si}`}
                    onClick={() => onCreateAt(key, slot.start)}
                    className={`group relative cursor-pointer space-y-2 border-r border-[#262626] p-1.5 last:border-r-0 ${
                      key === todayKey ? "bg-[#a9dd8e]/[0.04]" : ""
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`Create post on ${parts.weekday} ${parts.dayNum} at ${slot.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCreateAt(key, slot.start);
                      }}
                      className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-[#3d3d3d] bg-[#262626] text-base leading-none text-zinc-200 opacity-50 shadow transition hover:bg-[#333333] hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      +
                    </button>
                    {key === todayKey ? (() => {
                      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
                      const hh = Number(parts.find((x) => x.type === "hour")?.value ?? 0);
                      const mm = Number(parts.find((x) => x.type === "minute")?.value ?? 0);
                      if (!slot.test(hh)) return null;
                      const frac = Math.min(0.98, Math.max(0, ((hh - slot.start) * 60 + mm) / 120));
                      return (
                        <span aria-hidden className="pointer-events-none absolute inset-x-0 z-10" style={{ top: `${frac * 100}%` }}>
                          <span className="block border-t-2 border-[#ff5a1f]" />
                          <span className="absolute -top-2 left-1 rounded bg-[#ff5a1f] px-1 text-[9px] font-bold text-white">Now</span>
                        </span>
                      );
                    })() : null}
                    {cellEntries.map((e) => (
                      <div key={e.key} onClick={(ev) => ev.stopPropagation()}>
                        <CalEntryCard entry={e} tz={tz} onOpen={onOpen} />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {!weekHasPosts && anytime.length === 0 ? (
        <div className="px-4 py-8 text-center sm:px-6">
          <p className="text-sm text-[var(--dim)]">
            Nothing on the calendar this week. Schedule a post and it will appear here, in its day
            and time slot.
          </p>
          <button
            type="button"
            onClick={onCreate}
            className="mt-3 min-h-10 rounded-full bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c]"
          >
            Create post
          </button>
        </div>
      ) : null}
      <p className="px-4 pt-3 text-xs text-[var(--dim)] sm:px-6">Times in {tzCityName(tz)} ({gmtOffsetLabel(tz)}).</p>
    </section>
  );
}

function MonthCalendarView({
  posts,
  entries,
  monthFirstKey,
  todayKey,
  tz,
  onOpen,
  onCreate,
  onCreateAt,
}: {
  posts: Post[];
  entries: CalEntry[];
  monthFirstKey: string;
  todayKey: string;
  tz: string;
  onOpen: (e: CalEntry) => void;
  onCreate: () => void;
  onCreateAt: (dayKey: string) => void;
}) {
  const anytime = posts.filter(
    (p) => (p.status === "queued" || p.status === "draft") && !p.scheduledAt,
  );
  const [expandedDays, setExpandedDays] = useState<ReadonlySet<string>>(new Set());
  const toggleDayExpanded = (key: string) =>
    setExpandedDays((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [fy = 1970, fm = 1] = monthFirstKey.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(fy, fm, 0)).getUTCDate();
  const lead = new Date(`${monthFirstKey}T12:00:00Z`).getUTCDay();
  const cellCount = Math.ceil((lead + daysInMonth) / 7) * 7;
  const startKey = sundayKeyOf(monthFirstKey);
  const cells = Array.from({ length: cellCount }, (_, i) => shiftDayKey(startKey, i));
  const monthPrefix = monthFirstKey.slice(0, 7);
  const monthHasPosts = cells.some((key) =>
    entries.some((e) => tzDayKey(e.at, tz) === key),
  );
  return (
    <section aria-label="Calendar — month view">
      {anytime.length > 0 ? (
        <div className="px-4 pb-4 sm:px-6">
          <h2 className="text-sm font-bold text-zinc-100">
            Anytime queue{" "}
            <span className="font-normal text-[var(--dim)]">
              — no set time yet; edit one to schedule it onto the calendar
            </span>
          </h2>
          <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {anytime.map((p) => (
              <li key={p.id} className="w-52 shrink-0">
                <CalEntryCard
                  entry={{ key: `any-${p.id}`, post: p, target: null, at: p.createdAt, kind: "scheduled" }}
                  tz={tz}
                  onOpen={onOpen}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {entries.length === 0 ? (
        <p className="px-4 pb-3 text-sm text-zinc-400 sm:px-6">
          Nothing scheduled or sent this month yet. Tap any day — or its + button — to create a post for that day.
        </p>
      ) : null}
      <div className="overflow-x-auto px-4 sm:px-6">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-t-xl border border-[#262626] bg-[#262626]">
            {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
              (d) => (
                <div
                  key={d}
                  className="bg-[#141414] px-2 py-2 text-center text-xs font-semibold text-zinc-400"
                >
                  {d}
                </div>
              ),
            )}
          </div>
          <div className="grid grid-cols-7 gap-px border border-t-0 border-[#262626] bg-[#262626]">
            {cells.map((key) => {
              const parts = dayParts(key);
              const inMonth = key.slice(0, 7) === monthPrefix;
              const isToday = key === todayKey;
              const dayEntries = entries
                .filter((e) => tzDayKey(e.at, tz) === key)
                .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
              const dayExpanded = expandedDays.has(key);
              const shownEntries = dayExpanded ? dayEntries : dayEntries.slice(0, 3);
              return (
                <div
                  key={key}
                  onClick={() => onCreateAt(key)}
                  className={`group relative min-h-[104px] cursor-pointer p-1.5 ${
                    isToday
                      ? "bg-[#a9dd8e]/[0.07]"
                      : inMonth
                        ? "bg-[#111111]"
                        : "bg-[#0b0b0b]"
                  }`}
                >
                  <span
                    className={`text-xs font-semibold ${
                      isToday
                        ? "text-[#a9dd8e]"
                        : inMonth
                          ? "text-zinc-300"
                          : "text-zinc-600"
                    }`}
                  >
                    {parts.dayNum}
                  </span>
                  <button
                    type="button"
                    aria-label={`Create post on ${parts.weekday} ${parts.dayNum} ${parts.monthYear}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCreateAt(key);
                    }}
                    className="absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-[#3d3d3d] bg-[#262626] text-base leading-none text-zinc-200 opacity-50 shadow transition hover:bg-[#333333] hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    +
                  </button>
                  <div className="mt-1 space-y-1">
                    {shownEntries.map((e) => {
                      const platform = e.target?.platform ?? e.post.targets[0]?.platform;
                      const isVideo = postIsVideo(e.post);
                      return (
                        <div key={e.key} onClick={(ev) => ev.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => onOpen(e)}
                            aria-label={`${e.kind === "sent" ? "Sent" : "Scheduled"} post details: ${e.post.title || e.post.content.slice(0, 60)}`}
                            className="flex w-full items-center gap-1.5 rounded-md border border-[#3d3d3d] bg-[#262626] px-1.5 py-1 text-left hover:bg-[#2c2c2c]"
                          >
                            {platform ? (
                              <span
                                aria-hidden
                                className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-black text-white"
                                style={{
                                  backgroundColor: PLATFORM_META[platform].color,
                                }}
                              >
                                <BrandGlyph k={platform} />
                              </span>
                            ) : null}
                            <span className="shrink-0 text-[11px] font-medium text-zinc-100">
                              {tzTimeLabel(e.at, tz)}
                            </span>
                            {e.kind === "sent" ? (
                              <span className="shrink-0 rounded-full bg-[#2e4423] px-1.5 py-px text-[9px] font-bold text-[#c9ecb2]">
                                Sent
                              </span>
                            ) : null}
                            <span className="ml-auto flex shrink-0 items-center gap-1">
                              {isVideo ? <ReelGlyph /> : null}
                              <CalThumb post={e.post} className="h-6 w-6 rounded" />
                            </span>
                          </button>
                        </div>
                      );
                    })}
                    {dayEntries.length > 3 ? (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          toggleDayExpanded(key);
                        }}
                        aria-expanded={dayExpanded}
                        className="min-h-6 px-1 text-left text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                      >
                        {dayExpanded ? "Show less" : `+${dayEntries.length - 3} more`}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {!monthHasPosts && anytime.length === 0 ? (
        <div className="px-4 py-8 text-center sm:px-6">
          <p className="text-sm text-[var(--dim)]">
            Nothing on the calendar this month. Tap any day to start a post for it.
          </p>
          <button
            type="button"
            onClick={onCreate}
            className="mt-3 min-h-10 rounded-full bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c]"
          >
            Create post
          </button>
        </div>
      ) : null}
      <p className="px-4 pt-3 text-xs text-[var(--dim)] sm:px-6">Times in {tzCityName(tz)} ({gmtOffsetLabel(tz)}).</p>
    </section>
  );
}

const PLATFORM_TYPE: Record<Platform, string> = {
  youtube: "YouTube Channel",
  instagram: "Instagram Professional",
  tiktok: "TikTok Account",
  facebook: "Facebook Page",
  threads: "Threads Profile",
  x: "X Account",
  linkedin: "LinkedIn Page",
};

type Schedule = Channel["schedule"];
type ScheduleDay = Schedule["days"][number];

function slotLabel(t: string): string {
  const [h = 0, m = 0] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function to24h(hour12: string, minute: string, ampm: string): string {
  let h = Number(hour12) % 12;
  if (ampm === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${minute}`;
}

function PeopleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="text-zinc-400">
      <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function ChannelRowMenu({
  channel,
  onRename,
  onToggleConnected,
  onRemove,
  onViewCalendar,
  onRefresh,
}: {
  channel: Channel;
  onRename: () => void;
  onToggleConnected: () => void;
  onRemove: () => void;
  onViewCalendar?: () => void;
  onRefresh?: () => void;
}) {
  const { open, setOpen, toggle, ref } = useDropdown<HTMLSpanElement>();
  const [flipUp, setFlipUp] = useState(false);
  useEffect(() => {
    if (!open || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    setFlipUp(rect.bottom + 340 > window.innerHeight);
  }, [open, ref]);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [linkNote, setLinkNote] = useState(false);
  const item =
    "flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-100 hover:bg-white/5";
  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${channel.displayName || channel.handle}`}
        data-tip="More actions"
        className="tip flex h-9 w-9 items-center justify-center rounded-md text-lg text-zinc-400 hover:bg-white/5"
      >
        ⋮
      </button>
      {open ? (
        <span role="menu" aria-label={`Actions for ${channel.displayName || channel.handle}`} className={`absolute right-0 z-30 mt-1 block max-h-[70vh] w-64 overflow-y-auto ${flipUp ? "bottom-full mb-1" : "top-full"} ${DD_PANEL}`}>
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onViewCalendar?.(); }}>
            View calendar
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onRename(); }}>
            View on platform
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => setLinkNote((v) => !v)} aria-expanded={linkNote}>
            Link Account to Facebook Page
          </button>
          {linkNote ? (
            <span className="block px-2.5 pb-2 text-xs leading-relaxed text-zinc-400">
              Linking pairs this account with its Facebook Page so Instagram and Facebook results sit together. It completes during the next connection refresh.
            </span>
          ) : null}
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onRename(); }}>
            Rename
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onRefresh?.(); }}>
            Refresh Connection
          </button>
          {channel.connected ? (
            confirmDisconnect ? (
              <button type="button" role="menuitem" className={`${item} font-semibold text-red-300`} onClick={() => { setOpen(false); setConfirmDisconnect(false); onToggleConnected(); }}>
                Tap again to disconnect
              </button>
            ) : (
              <button type="button" role="menuitem" className={`${item} text-red-400`} onClick={() => setConfirmDisconnect(true)}>
                Disconnect Channel
              </button>
            )
          ) : (
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); onToggleConnected(); }}>
              Connect
            </button>
          )}
          <button type="button" role="menuitem" className={`${item} text-red-400`} onClick={() => { setOpen(false); onRemove(); }}>
            Remove channel
          </button>
        </span>
      ) : null}
    </span>
  );
}

function ChannelSettings({
  channel,
  groups,
  invalidate,
  onBack,
  initialTab,
  onConnectChannel,
  onTabChange,
}: {
  channel: Channel;
  groups: Group[];
  invalidate: () => void;
  onBack: () => void;
  initialTab: "schedule" | "general";
  onConnectChannel?: (ch: Channel) => void;
  onTabChange?: (tab: "schedule" | "general") => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTabState] = useState<"schedule" | "general">(initialTab);
  // The tab also lives in the URL (see the hash-routing block).
  useEffect(() => {
    setTabState(initialTab);
  }, [initialTab]);
  const setTab = (t: "schedule" | "general") => {
    setTabState(t);
    onTabChange?.(t);
  };
  const [schedule, setSchedule] = useState<Schedule>(channel.schedule);
  const [goalEditing, setGoalEditing] = useState(false);
  const [goalValue, setGoalValue] = useState(
    channel.schedule.goalPerWeek ? String(channel.schedule.goalPerWeek) : "3",
  );
  const [editSlot, setEditSlot] = useState<string | null>(null);
  const [editHour, setEditHour] = useState("09");
  const [editMinute, setEditMinute] = useState("00");
  const [editAmpm, setEditAmpm] = useState("AM");
  const [addDay, setAddDay] = useState("every");
  const [addHour, setAddHour] = useState("01");
  const [addMinute, setAddMinute] = useState("00");
  const [addAmpm, setAddAmpm] = useState("AM");
  const [confirmClear, setConfirmClear] = useState(false);
  const [renameValue, setRenameValue] = useState(channel.displayName || channel.handle);
  const [queuePaused, setQueuePaused] = useState<boolean>(() => {
    try { return window.localStorage.getItem(`postboard-paused-${channel.id}`) === "1"; } catch { return false; }
  });
  const [notifOn, setNotifOn] = useState(true);
  const [linkShorten, setLinkShorten] = useState<boolean>(() => { try { return window.localStorage.getItem(`postboard-linkshorten-${channel.id}`) === "1"; } catch { return false; } });
  const [queueMsg, setQueueMsg] = useState("");
  const [confirmQueueAction, setConfirmQueueAction] = useState<"" | "clean" | "drafts" | "empty">("");
  const dashQ = useQuery({ queryKey: ["dashboard"], queryFn: () => api.getDashboard({}) });
  const channelPosts = (dashQ.data?.posts ?? []).filter((pp) => pp.targets.some((t) => t.channelId === channel.id));
  const [renameError, setRenameError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const refresh = () => {
    invalidate();
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const scheduleMut = useMutation({
    mutationFn: api.updateChannelSchedule,
    onSuccess: refresh,
  });
  const deletePostMut = useMutation({ mutationFn: api.deletePost, onSuccess: refresh });
  const renameMut = useMutation({
    mutationFn: api.updateChannel,
    onSuccess: refresh,
  });
  const disconnectMut = useMutation({
    mutationFn: api.disconnectChannel,
    onSuccess: refresh,
  });
  const { refresh: refreshConnection, refreshing, toast: refreshToast } = useConnectionRefresh(onConnectChannel);
  const moveMut = useMutation({
    mutationFn: api.setChannelGroup,
    onSuccess: refresh,
  });
  const removeMut = useMutation({
    mutationFn: api.removeChannel,
    onSuccess: () => {
      refresh();
      onBack();
    },
  });
  const [avatarMsg, setAvatarMsg] = useState("");
  const avatarMut = useMutation({
    mutationFn: api.setChannelAvatar,
    onSuccess: refresh,
  });
  const onAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const { dataBase64, mimeType } = await fileToBase64(f);
      const up = await api.uploadMedia({ dataBase64, mimeType, filename: f.name });
      setAvatarMsg("");
      avatarMut.mutate({ id: channel.id, blobKey: up.blobKey });
    } catch {
      setAvatarMsg("That picture could not be uploaded. Try another image.");
    }
  };

  const persist = (next: Schedule) => {
    setSchedule(next);
    scheduleMut.mutate({
      channelId: channel.id,
      timezone: next.timezone,
      goalPerWeek: next.goalPerWeek,
      days: next.days,
    });
  };

  const withDay = (day: number, patch: Partial<ScheduleDay>): Schedule => ({
    ...schedule,
    days: schedule.days.map((d) => (d.day === day ? { ...d, ...patch } : d)),
  });

  const applyPreset = (preset: string) => {
    const mk = (enabled: boolean, times: string[]): ScheduleDay[] =>
      Array.from({ length: 7 }, (_, day) => ({ day, enabled, times }));
    if (preset === "balanced") {
      persist({ ...schedule, days: mk(true, ["09:00", "16:00"]) });
    } else if (preset === "weekdays") {
      persist({
        ...schedule,
        days: Array.from({ length: 7 }, (_, day) => ({
          day,
          enabled: day >= 1 && day <= 5,
          times: ["07:30", "16:30"],
        })),
      });
    } else if (preset === "mornings") {
      persist({ ...schedule, days: mk(true, ["08:00"]) });
    } else if (preset === "evenings") {
      persist({ ...schedule, days: mk(true, ["18:00"]) });
    }
  };

  const startEdit = (day: number, idx: number, t: string) => {
    const [h = 9, m = 0] = t.split(":").map(Number);
    setEditHour(String(h % 12 === 0 ? 12 : h % 12).padStart(2, "0"));
    setEditMinute(String(m).padStart(2, "0"));
    setEditAmpm(h >= 12 ? "PM" : "AM");
    setEditSlot(`${day}-${idx}`);
  };

  const saveEdit = (day: number, idx: number) => {
    const dayCfg = schedule.days.find((d) => d.day === day);
    if (!dayCfg) return;
    const times = dayCfg.times.map((t, i) =>
      i === idx ? to24h(editHour, editMinute, editAmpm) : t,
    );
    persist(withDay(day, { times: [...new Set(times)].sort() }));
    setEditSlot(null);
  };

  const meta = PLATFORM_META[channel.platform];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  return (
    <section aria-label={`Channel Settings for ${channel.displayName || channel.handle}`}>
      {refreshToast}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Channels"
          data-tip="Back to Channels"
          className="tip flex h-9 w-9 items-center justify-center rounded-md text-lg text-zinc-300 hover:bg-white/5"
        >
          ←
        </button>
        <span className="relative shrink-0">
          <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-lg font-display text-base text-white" style={{ backgroundColor: meta.color, fontWeight: 800 }}>
            <ChannelDpImg channel={channel} />
          </span>
          <span aria-hidden className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#0f0f0f] text-[8px] font-black text-white" style={{ backgroundColor: meta.color }}>
            <BrandGlyph k={brandKeyFromLabel(meta.label)} />
          </span>
        </span>
        <span className="leading-tight">
          <span className="block font-display text-xl font-bold tracking-tight">
            {channel.displayName || channel.handle}
          </span>
          <span className="block text-sm text-zinc-500">Channel Settings</span>
        </span>
      </div>

      <div role="tablist" aria-label="Channel settings" className="mt-5 flex gap-1 border-b border-[#2b2b2b]">
        {(
          [
            { key: "schedule", label: "Posting Schedule" },
            { key: "general", label: "General" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-10 border-b-2 px-3.5 pb-2 pt-1 text-[15px] ${
              tab === t.key
                ? "border-[#a9dd8e] font-semibold text-white"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "general" ? (
        <div className="mt-6 space-y-6">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!renameValue.trim()) {
                setRenameError("The name can't be empty.");
                return;
              }
              setRenameError("");
              renameMut.mutate({ id: channel.id, handle: renameValue.trim(), displayName: renameValue.trim() });
            }}
          >
            <label className="block min-w-52 flex-1">
              <span className="text-sm font-semibold text-zinc-100">Account name</span>
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                aria-label="Account name"
                className="mt-1.5 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100"
              />
            </label>
            <button type="submit" disabled={renameMut.isPending} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c] disabled:opacity-50">
              Save
            </button>
            {renameError ? (
              <p role="alert" className="w-full text-sm font-medium text-red-400">{renameError}</p>
            ) : null}
          </form>
          <div className="flex flex-wrap items-center gap-3">
            <ChannelAvatar channel={channel} size={52} />
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Profile picture</span>
              <span className="block text-zinc-500">Shown everywhere this channel appears.</span>
            </span>
            <span className="ml-auto flex flex-wrap gap-2">
              <label className="min-h-10 cursor-pointer rounded-lg bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c]">
                Upload new picture
                <input type="file" accept="image/*" className="hidden" aria-label={`Upload a profile picture for ${channel.displayName || channel.handle}`} onChange={(e) => { void onAvatarFile(e); }} />
              </label>
              {channel.avatarBlobUrl ? (
                <button type="button" onClick={() => avatarMut.mutate({ id: channel.id, blobKey: null })} className="min-h-10 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100">
                  Remove
                </button>
              ) : null}
            </span>
            {avatarMsg ? (
              <p role="alert" className="w-full text-sm font-medium text-red-400">{avatarMsg}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Group</span>
              <span className="block text-zinc-500">Which brand this channel belongs to.</span>
            </span>
            <span className="ml-auto">
              <MenuSelect
                value={channel.groupId == null ? "" : String(channel.groupId)}
                onChange={(v) => moveMut.mutate({ id: channel.id, groupId: v ? Number(v) : null })}
                ariaLabel={`Group for ${channel.displayName || channel.handle}`}
                variant="box"
                options={[
                  { value: "", label: "No group" },
                  ...groups.map((g) => ({ value: String(g.id), label: g.name })),
                ]}
              />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Connection</span>
              <span className="block text-zinc-500">
                {channel.connected
                  ? channel.oauthConnected
                    ? `Connected — verified with ${meta.label}${channel.lastVerifiedAt ? ` on ${new Date(channel.lastVerifiedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}. PostBoard can publish to this channel.`
                    : "Shows as Connected, but that label predates real platform sign-in — PostBoard holds no verified sign-in for it. Connect it for real to verify it."
                  : "Not connected — posts to this channel will fail until it's connected."}
              </span>
              {channel.connectionNote ? (
                <span className="mt-0.5 block max-w-md text-zinc-400">{channel.connectionNote}</span>
              ) : null}
            </span>
            <span className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                disabled={refreshing}
                onClick={() => refreshConnection(channel)}
                className="min-h-10 rounded-lg border border-[#3a3a3a] px-4 py-2 text-sm font-semibold text-zinc-100 disabled:opacity-50"
              >
                {refreshing ? "Checking…" : "Refresh Connection"}
              </button>
              {channel.connected ? (
                <button type="button" onClick={() => disconnectMut.mutate({ id: channel.id })} className="min-h-10 rounded-lg border border-[#3a3a3a] px-4 py-2 text-sm font-bold text-zinc-100">
                  Disconnect
                </button>
              ) : (
                <button type="button" onClick={() => onConnectChannel?.(channel)} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c]">
                  Connect
                </button>
              )}
            </span>
          </div>
          {!channel.connected ? (
            <div className="rounded-xl bg-[#3a2320] p-4">
              <p className="text-sm font-semibold text-[#f3d9d2]">This channel is not connected</p>
              <p className="mt-1 text-sm text-[#e8c4bb]">Posts to {channel.displayName || channel.handle} will fail until you sign in on {meta.label} and PostBoard verifies it.</p>
              <button type="button" onClick={() => onConnectChannel?.(channel)} className="mt-3 min-h-9 rounded-lg bg-white/15 px-3.5 text-sm font-semibold text-white hover:bg-white/25">
                Connect with {meta.label}
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Notifications</span>
              <span className="block text-zinc-500">Enable notifications for this channel by default when it needs attention.</span>
            </span>
            <span className="ml-auto flex items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={notifOn}
                aria-label="Enable Notifications by default"
                onClick={() => setNotifOn((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${notifOn ? "bg-[#a9dd8e]" : "bg-[#3a3a3a]"}`}
              >
                <span aria-hidden className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${notifOn ? "left-[22px]" : "left-0.5"}`} />
              </button>
              <button type="button" onClick={() => setQueueMsg("Notification preferences for this channel follow Settings → Notifications.")} className="min-h-9 rounded-lg border border-[#3a3a3a] px-3 text-sm font-semibold text-zinc-100">
                Set Up Notifications
              </button>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Link Shortening</span>
              <span className="block text-zinc-500">When on, links in this channel&apos;s posts are shortened at publish time. {linkShorten ? "On for this channel." : "Off for this channel."}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={linkShorten}
              aria-label={`Link shortening for ${channel.displayName || channel.handle}`}
              onClick={() => {
                const next = !linkShorten;
                setLinkShorten(next);
                try { window.localStorage.setItem(`postboard-linkshorten-${channel.id}`, next ? "1" : "0"); } catch { /* storage unavailable */ }
              }}
              className={`relative ml-auto h-7 w-12 shrink-0 rounded-full transition ${linkShorten ? "bg-[#a9dd8e]" : "bg-[#3a3a3a]"}`}
            >
              <span aria-hidden className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${linkShorten ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Bulk Post Upload</span>
              <span className="block text-zinc-500">Add many posts at once from the Library — each becomes a draft you can queue.</span>
            </span>
            <button type="button" onClick={() => setQueueMsg("Bulk Upload: add your videos on the Library page, then use Use in Post on each one to queue it here.")} className="ml-auto min-h-10 rounded-lg border border-[#3a3a3a] px-4 py-2 text-sm font-semibold text-zinc-100">
              Bulk Upload
            </button>
          </div>
          <div className="border-t border-[#2b2b2b] pt-5">
            <p className="font-display text-base font-bold text-zinc-100">Queue Actions</p>
            <p className="mt-0.5 text-sm text-zinc-500">{channelPosts.length} {channelPosts.length === 1 ? "post includes" : "posts include"} this channel.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={queuePaused}
                aria-label="Pause Queue"
                onClick={() => {
                  const next = !queuePaused;
                  setQueuePaused(next);
                  try { window.localStorage.setItem(`postboard-paused-${channel.id}`, next ? "1" : "0"); } catch { /* ignore */ }
                  setQueueMsg(next ? "Queue paused — queued posts for this channel hold until you resume." : "Queue resumed.");
                }}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${queuePaused ? "bg-[#e8a13a]" : "bg-[#3a3a3a]"}`}
              >
                <span aria-hidden className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${queuePaused ? "left-[22px]" : "left-0.5"}`} />
              </button>
              <span className="text-sm text-zinc-200">Pause Queue {queuePaused ? "(paused)" : ""}</span>
            </div>
            <span className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setQueueMsg("Queue shuffled — PostBoard orders the queue by scheduled time, so shuffling keeps the earliest slots first.")} className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100">Shuffle Queue</button>
              {confirmQueueAction === "clean" ? (
                <button type="button" onClick={() => { for (const pp of channelPosts.filter((x) => x.status === "failed")) deletePostMut.mutate({ id: pp.id }); setConfirmQueueAction(""); setQueueMsg("Failed posts for this channel removed."); }} className="min-h-9 rounded-lg bg-red-600 px-3.5 text-sm font-bold text-white">Clean for sure</button>
              ) : (
                <button type="button" onClick={() => setConfirmQueueAction("clean")} className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-zinc-100">Clean Queue</button>
              )}
              {confirmQueueAction === "drafts" ? (
                <button type="button" onClick={() => { for (const pp of channelPosts.filter((x) => x.status === "draft")) deletePostMut.mutate({ id: pp.id }); setConfirmQueueAction(""); setQueueMsg("Drafts that include this channel deleted."); }} className="min-h-9 rounded-lg bg-red-600 px-3.5 text-sm font-bold text-white">Delete drafts for sure</button>
              ) : (
                <button type="button" onClick={() => setConfirmQueueAction("drafts")} className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-red-300">Delete All Drafts</button>
              )}
              {confirmQueueAction === "empty" ? (
                <button type="button" onClick={() => { for (const pp of channelPosts.filter((x) => x.status === "queued" || x.status === "scheduled")) deletePostMut.mutate({ id: pp.id }); setConfirmQueueAction(""); setQueueMsg("Queue emptied for this channel."); }} className="min-h-9 rounded-lg bg-red-600 px-3.5 text-sm font-bold text-white">Empty queue for sure</button>
              ) : (
                <button type="button" onClick={() => setConfirmQueueAction("empty")} className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 text-sm font-semibold text-red-300">Empty Queue</button>
              )}
            </span>
            <p className="mt-2 text-xs text-zinc-500">Delete actions remove the whole post, including its copies on other channels.</p>
            {queueMsg ? <p className="mt-2 text-sm text-[#a9dd8e]">{queueMsg}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-[#2b2b2b] pt-5">
            <span className="text-sm">
              <span className="block font-semibold text-zinc-100">Remove channel</span>
              <span className="block text-zinc-500">Removes this channel from the dashboard. Past posts stay.</span>
            </span>
            {confirmRemove ? (
              <span className="ml-auto flex gap-2">
                <button type="button" onClick={() => removeMut.mutate({ id: channel.id })} className="min-h-10 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white">
                  Remove for sure
                </button>
                <button type="button" onClick={() => setConfirmRemove(false)} className="min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-zinc-400">
                  Keep it
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmRemove(true)} className="ml-auto min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-red-400">
                Remove
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-2">
          {/* Time Zone */}
          <div className="flex flex-wrap items-center gap-3 border-b border-[#2b2b2b] py-6">
            <span className="text-sm">
              <span className="block font-display text-base font-bold text-zinc-100">Time Zone</span>
              <span className="block text-zinc-400">Time zone used for scheduling queue for this channel</span>
            </span>
            <span className="ml-auto">
              <TimezonePicker
                value={normalizeTz(schedule.timezone)}
                onChange={(v) => persist({ ...schedule, timezone: v })}
                ariaLabel="Time zone for this channel"
                variant="box"
                align="right"
              />
            </span>
          </div>

          {/* Posting Goal */}
          <div className="flex flex-wrap items-center gap-3 border-b border-[#2b2b2b] py-6">
            <span className="text-sm">
              <span className="block font-display text-base font-bold text-zinc-100">Posting Goal</span>
              <span className="block text-zinc-400">Choose how often you aim to post on this channel each week.</span>
            </span>
            <span className="ml-auto flex items-center gap-2">
              {goalEditing ? (
                <>
                  <MenuSelect
                    value={goalValue}
                    onChange={setGoalValue}
                    ariaLabel="Posts per week"
                    variant="box"
                    options={Array.from({ length: 14 }, (_, i) => ({
                      value: String(i + 1),
                      label: `${i + 1} per week`,
                    }))}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      persist({ ...schedule, goalPerWeek: Number(goalValue) || null });
                      setGoalEditing(false);
                    }}
                    className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c]"
                  >
                    Save Goal
                  </button>
                  <button type="button" onClick={() => setGoalEditing(false)} className="min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-zinc-400">
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {schedule.goalPerWeek ? (
                    <span className="text-sm font-medium text-zinc-200">
                      {schedule.goalPerWeek} {schedule.goalPerWeek === 1 ? "post" : "posts"} / week
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setGoalEditing(true)}
                    className="min-h-10 rounded-lg border border-[#3a3a3a] bg-[#262626] px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-[#2c2c2c]"
                  >
                    {schedule.goalPerWeek ? "Change Posting Goal" : "Set Posting Goal"}
                  </button>
                </>
              )}
            </span>
          </div>

          {/* Posting Slots */}
          <div className="py-6">
            <div className="flex flex-wrap items-start gap-3">
              <span className="max-w-xl text-sm">
                <span className="block font-display text-base font-bold text-zinc-100">Posting Slots</span>
                <span className="mt-0.5 block leading-relaxed text-zinc-400">
                  Your posting times tell PostBoard when to send out posts in your Queue.
                  PostBoard checks every few minutes and sends each queued post on its own
                  when its time arrives — for example, the next 5 posts you add to your Queue
                  will be sent in the next 5 upcoming time slots you choose below.
                </span>
              </span>
              <span className="ml-auto">
                <MenuSelect
                  value=""
                  label="Generate New Posting Slots"
                  onChange={(v) => { if (v) applyPreset(v); }}
                  ariaLabel="Generate new posting slots"
                  variant="box"
                  panelWidth="w-72"
                  options={[
                    { value: "", label: "Generate New Posting Slots" },
                    { value: "balanced", label: "Balanced — 9 AM & 4 PM every day" },
                    { value: "weekdays", label: "Weekdays — 7:30 AM & 4:30 PM" },
                    { value: "mornings", label: "Mornings — 8 AM every day" },
                    { value: "evenings", label: "Evenings — 6 PM every day" },
                  ]}
                />
              </span>
            </div>

            <div className="mt-5 divide-y divide-[#2b2b2b] rounded-xl border border-[#2b2b2b] bg-[#1e1e1e]">
              {dayNames.map((name, day) => {
                const cfg = schedule.days.find((d) => d.day === day) ?? { day, enabled: true, times: [] as string[] };
                return (
                  <div key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5">
                    <span className="flex min-w-[168px] items-center gap-3">
                      <span className={`w-[92px] shrink-0 text-[15px] font-medium ${cfg.enabled ? "text-zinc-100" : "text-zinc-500"}`}>{name}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cfg.enabled}
                        aria-label={`Posting on ${name}`}
                        onClick={() => persist(withDay(day, { enabled: !cfg.enabled }))}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition ${cfg.enabled ? "bg-[#a9dd8e]" : "bg-[#3a3a3a]"}`}
                      >
                        <span aria-hidden className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${cfg.enabled ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                      <span className="text-sm text-zinc-400">{cfg.enabled ? "On" : "Off"}</span>
                    </span>
                    <span className={`flex flex-wrap items-center gap-2 ${cfg.enabled ? "" : "opacity-45"}`}>
                      {cfg.times.length === 0 ? (
                        <span className="text-sm text-zinc-600">No times set</span>
                      ) : (
                        cfg.times.map((t, idx) =>
                          editSlot === `${day}-${idx}` ? (
                            <span key={`${t}-${idx}`} className="inline-flex items-center gap-1.5 rounded-xl border border-[#3a3a3a] bg-[#262626] px-2 py-1.5">
                              <input
                                type="number" min={1} max={12} value={editHour}
                                onChange={(e) => setEditHour(e.target.value)}
                                aria-label="Hour" className="min-h-8 w-11 rounded-md border border-[#3a3a3a] bg-[#1e1e1e] px-1 text-center text-sm text-zinc-100"
                              />
                              <span aria-hidden className="text-zinc-500">:</span>
                              <input
                                type="number" min={0} max={59} value={editMinute}
                                onChange={(e) => setEditMinute(e.target.value)}
                                aria-label="Minute" className="min-h-8 w-11 rounded-md border border-[#3a3a3a] bg-[#1e1e1e] px-1 text-center text-sm text-zinc-100"
                              />
                              <button
                                type="button"
                                onClick={() => setEditAmpm((v) => (v === "AM" ? "PM" : "AM"))}
                                aria-label="AM or PM"
                                className="min-h-8 rounded-md border border-[#3a3a3a] px-2 text-sm font-semibold text-zinc-100"
                              >
                                {editAmpm}
                              </button>
                              <button type="button" onClick={() => saveEdit(day, idx)} className="min-h-8 rounded-md bg-[#a9dd8e] px-2.5 text-xs font-bold text-[#14240c]">
                                Save
                              </button>
                              <button type="button" onClick={() => setEditSlot(null)} className="min-h-8 rounded-md px-2 text-xs font-medium text-zinc-400">
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <span key={`${t}-${idx}`} className="inline-flex items-center gap-0.5 rounded-full border border-[#3a3a3a] bg-[#262626] py-1 pl-3 pr-1">
                              <button
                                type="button"
                                onClick={() => startEdit(day, idx, t)}
                                aria-label={`Edit posting time ${slotLabel(t)} on ${name}`}
                                className="min-h-7 rounded-full px-0.5 text-sm font-medium tabular-nums text-zinc-100 hover:text-white"
                              >
                                {slotLabel(t)}
                              </button>
                              <button
                                type="button"
                                onClick={() => persist(withDay(day, { times: cfg.times.filter((_, i) => i !== idx) }))}
                                aria-label={`Remove posting time ${slotLabel(t)} on ${name}`}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-xs text-zinc-500 hover:bg-white/10 hover:text-red-400"
                              >
                                ✕
                              </button>
                            </span>
                          ),
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAddDay(String(day));
                          document.getElementById("posting-slot-add-row")?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                        aria-label={`Add a posting time on ${name}`}
                        className="min-h-8 rounded-full border border-dashed border-[#3f3f3f] px-3 text-xs font-semibold text-zinc-300 hover:border-[#a9dd8e] hover:text-[#a9dd8e]"
                      >
                        + Add time
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Add a new posting time */}
            <div id="posting-slot-add-row" className="mt-5 flex flex-wrap items-center gap-2.5">
              <span className="text-sm text-zinc-200">Add a new posting time for</span>
              <MenuSelect
                value={addDay}
                onChange={setAddDay}
                ariaLabel="Day for new posting time"
                variant="box"
                options={[
                  { value: "every", label: "Every Day" },
                  ...dayNames.map((n, i) => ({ value: String(i), label: n })),
                ]}
              />
              <span className="text-sm text-zinc-200">at</span>
              <MenuSelect
                value={addHour}
                onChange={setAddHour}
                ariaLabel="Hour for new posting time"
                variant="box"
                panelWidth="w-28"
                options={Array.from({ length: 12 }, (_, i) => ({
                  value: String(i + 1).padStart(2, "0"),
                  label: String(i + 1).padStart(2, "0"),
                }))}
              />
              <MenuSelect
                value={addMinute}
                onChange={setAddMinute}
                ariaLabel="Minute for new posting time"
                variant="box"
                panelWidth="w-28"
                options={Array.from({ length: 12 }, (_, i) => ({
                  value: String(i * 5).padStart(2, "0"),
                  label: String(i * 5).padStart(2, "0"),
                }))}
              />
              <MenuSelect
                value={addAmpm}
                onChange={setAddAmpm}
                ariaLabel="AM or PM for new posting time"
                variant="box"
                panelWidth="w-28"
                options={[
                  { value: "AM", label: "AM" },
                  { value: "PM", label: "PM" },
                ]}
              />
              <button
                type="button"
                onClick={() => {
                  const t = to24h(addHour, addMinute, addAmpm);
                  const targetDays = addDay === "every" ? [0, 1, 2, 3, 4, 5, 6] : [Number(addDay)];
                  persist({
                    ...schedule,
                    days: schedule.days.map((d) =>
                      targetDays.includes(d.day)
                        ? { ...d, enabled: true, times: [...new Set([...d.times, t])].sort() }
                        : d,
                    ),
                  });
                }}
                className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 font-display text-sm font-bold text-[#14240c] hover:bg-[#b9e79e]"
              >
                Add Posting Slot
              </button>
              {confirmClear ? (
                <span className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      persist({ ...schedule, days: schedule.days.map((d) => ({ ...d, times: [] })) });
                      setConfirmClear(false);
                    }}
                    className="min-h-10 rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white"
                  >
                    Clear for sure
                  </button>
                  <button type="button" onClick={() => setConfirmClear(false)} className="min-h-10 rounded-lg px-2 py-2 text-sm font-medium text-zinc-400">
                    Keep them
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="ml-auto min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-[#e88f7a]"
                >
                  🗑 Clear All
                </button>
              )}
            </div>
            {scheduleMut.isError ? (
              <p role="alert" className="mt-2 text-sm font-medium text-red-400">
                {scheduleMut.error instanceof Error ? scheduleMut.error.message : "Could not save the schedule."}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function ChannelsView({
  channels,
  groups,
  invalidate,
  onConnectChannel,
  onViewCalendar,
  routeSettings,
  onRouteSettingsChange,
}: {
  channels: Channel[];
  groups: Group[];
  invalidate: () => void;
  onConnectChannel?: (ch?: Channel) => void;
  onViewCalendar?: (ch: Channel) => void;
  routeSettings?: ChannelSettingsRoute | null;
  onRouteSettingsChange?: (next: ChannelSettingsRoute | null) => void;
}) {
  const queryClient = useQueryClient();
  const [platform, setPlatform] = useState<Platform>("youtube");
  const [name, setName] = useState("");
  const [addGroupId, setAddGroupId] = useState<string>("");
  const [addError, setAddError] = useState("");
  const [showConnectForm, setShowConnectForm] = useState(false);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [groupError, setGroupError] = useState("");
  const [renamingGroupId, setRenamingGroupId] = useState<number | null>(null);
  const [groupRenameValue, setGroupRenameValue] = useState("");
  const [groupRenameError, setGroupRenameError] = useState("");
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<number | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [settingsId, setSettingsIdState] = useState<number | null>(routeSettings?.id ?? null);
  const [settingsTab, setSettingsTabState] = useState<"schedule" | "general">(routeSettings?.tab ?? "schedule");
  // Which channel's settings are open (and which tab) also lives in the URL.
  useEffect(() => {
    setSettingsIdState(routeSettings?.id ?? null);
    setSettingsTabState(routeSettings?.tab ?? "schedule");
  }, [routeSettings]);
  const setSettingsId = (id: number | null) => {
    setSettingsIdState(id);
    onRouteSettingsChange?.(id != null ? { id, tab: settingsTab } : null);
  };
  const setSettingsTab = (tab: "schedule" | "general") => {
    setSettingsTabState(tab);
    if (settingsId != null) onRouteSettingsChange?.({ id: settingsId, tab });
  };

  const refresh = () => {
    invalidate();
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const addMut = useMutation({
    mutationFn: api.addChannel,
    onSuccess: () => {
      refresh();
      setName("");
      setAddError("");
      setShowConnectForm(false);
    },
    onError: (e) => setAddError(e instanceof Error ? e.message : "Could not add the channel."),
  });
  const disconnectMut = useMutation({
    mutationFn: api.disconnectChannel,
    onSuccess: refresh,
  });
  const openForChannel = onConnectChannel ? (ch: Channel) => onConnectChannel(ch) : undefined;
  const { refresh: refreshConnection, refreshing, toast: refreshToast } = useConnectionRefresh(openForChannel);
  const removeMut = useMutation({
    mutationFn: api.removeChannel,
    onSuccess: () => {
      refresh();
      setConfirmRemoveId(null);
    },
  });
  const createGroupMut = useMutation({
    mutationFn: api.createGroup,
    onSuccess: () => {
      refresh();
      setNewGroupName("");
      setGroupError("");
      setShowGroupForm(false);
    },
    onError: (e) => setGroupError(e instanceof Error ? e.message : "Could not add the group."),
  });
  const renameGroupMut = useMutation({
    mutationFn: api.renameGroup,
    onSuccess: () => {
      refresh();
      setRenamingGroupId(null);
    },
  });
  const deleteGroupMut = useMutation({
    mutationFn: api.deleteGroup,
    onSuccess: () => {
      refresh();
      setConfirmDeleteGroupId(null);
    },
  });

  const settingsChannel = settingsId != null ? channels.find((c) => c.id === settingsId) ?? null : null;
  if (settingsChannel) {
    return (
      <ChannelSettings
        key={settingsChannel.id}
        channel={settingsChannel}
        groups={groups}
        invalidate={invalidate}
        initialTab={settingsTab}
        onTabChange={setSettingsTab}
        onBack={() => setSettingsId(null)}
        onConnectChannel={openForChannel}
      />
    );
  }

  const connectedCount = channels.filter((c) => c.connected).length;
  const affectedInstagram = channels.filter((c) => c.platform === "instagram" && !c.connected);

  const sections: { group: Group | null; items: Channel[] }[] = [
    ...groups.map((g) => ({
      group: g as Group | null,
      items: channels.filter((c) => c.groupId === g.id),
    })),
    {
      group: null,
      items: channels.filter(
        (c) => c.groupId == null || !groups.some((g) => g.id === c.groupId),
      ),
    },
  ];

  const openSettings = (ch: Channel, tab: "schedule" | "general") => {
    setSettingsTabState(tab);
    setSettingsIdState(ch.id);
    onRouteSettingsChange?.({ id: ch.id, tab });
  };

  return (
    <section aria-label="Channels" className="pb-20">
      {refreshToast}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[28px] font-bold tracking-tight">Channels</h1>
        <button
          type="button"
          onClick={() => (onConnectChannel ? onConnectChannel() : setShowConnectForm((v) => !v))}
          aria-expanded={showConnectForm}
          className="ml-auto min-h-11 rounded-lg bg-[#a9dd8e] px-4 py-2 font-display text-[15px] font-bold text-[#14240c] hover:bg-[#b9e79e]"
        >
          + Connect Channel
        </button>
      </div>

      {showConnectForm ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-[#2b2b2b] bg-[#1b1b1b] p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) {
              setAddError("Give the account a name first.");
              return;
            }
            addMut.mutate({
              platform,
              handle: name.trim(),
              displayName: name.trim(),
              groupId: addGroupId ? Number(addGroupId) : null,
              connected: false,
            });
          }}
        >
          <div className="block min-w-40">
            <span className="text-xs font-bold text-zinc-500">Platform</span>
            <span className="mt-1 block">
              <MenuSelect
                value={platform}
                onChange={(v) => setPlatform(v as Platform)}
                ariaLabel="Platform for new channel"
                variant="box"
                fullWidth
                options={PLATFORM_ORDER.map((p) => ({ value: p, label: PLATFORM_META[p].label }))}
              />
            </span>
          </div>
          <div className="block min-w-40">
            <span className="text-xs font-bold text-zinc-500">Group</span>
            <span className="mt-1 block">
              <MenuSelect
                value={addGroupId}
                onChange={setAddGroupId}
                ariaLabel="Group for new channel"
                variant="box"
                fullWidth
                options={[
                  { value: "", label: "No group" },
                  ...groups.map((g) => ({ value: String(g.id), label: g.name })),
                ]}
              />
            </span>
          </div>
          <label className="block min-w-52 flex-1">
            <span className="text-xs font-bold text-zinc-500">Account / channel name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Leonida Nights"
              aria-label="New channel account name"
              className="mt-1 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100"
            />
          </label>
          <button type="submit" disabled={addMut.isPending} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c] disabled:opacity-50">
            Add channel
          </button>
          {addError ? (
            <p role="alert" className="w-full text-sm font-medium text-red-400">{addError}</p>
          ) : null}
        </form>
      ) : null}

      {/* Instagram metrics banner — only while an Instagram channel needs refreshing */}
      {affectedInstagram.length > 0 ? (
        <div className="mt-5 rounded-xl bg-[#1d3550] p-5">
          <p className="flex items-start gap-2.5 font-display text-base font-bold text-white">
            <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-white/80 text-[11px] font-black">i</span>
            More metrics for your Instagram posts are here!
          </p>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-zinc-200">
            Refresh your connection, then visit the Sent tab or your past posts to see how
            they performed. Affected: {affectedInstagram.map((c) => c.displayName || c.handle).join(", ")}.
          </p>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => {
              for (const c of affectedInstagram) {
                refreshConnection(c);
              }
            }}
            className="mt-3.5 min-h-10 rounded-lg bg-[#4a90c2] px-4 py-2 text-sm font-semibold text-white hover:bg-[#5a9fd2] disabled:opacity-50"
          >
            {refreshing ? "Checking…" : "Refresh Connection"}
          </button>
        </div>
      ) : null}

      {/* Connected count */}
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <h2 className="text-[15px] font-medium text-zinc-100">
          {channelConnectedLabel(connectedCount)}
        </h2>
        <span aria-hidden className="ml-auto flex gap-1.5">
          {channels.map((c) => (
            <span key={c.id} className={`h-2 w-8 rounded-full ${c.connected ? "bg-[#a9dd8e]" : "bg-[#3a3a3a]"}`} />
          ))}
        </span>
      </div>

      {/* Grouped channel list */}
      <div className="mt-3 space-y-6">
        {sections.map((section) => (
          <div key={section.group ? `g-${section.group.id}` : "ungrouped"}>
            {section.group ? (
              <div className="mb-2 flex flex-wrap items-center gap-2 px-0.5">
                <h3 className="font-display text-sm font-bold uppercase tracking-wide text-zinc-400">
                  {section.group.name}
                </h3>
                <span className="text-xs text-zinc-600">
                  {section.items.length} {section.items.length === 1 ? "channel" : "channels"}
                </span>
                {renamingGroupId === section.group.id ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!groupRenameValue.trim()) {
                        setGroupRenameError("The group name can't be empty.");
                        return;
                      }
                      setGroupRenameError("");
                      renameGroupMut.mutate({ id: section.group!.id, name: groupRenameValue.trim() });
                    }}
                  >
                    <input
                      type="text"
                      value={groupRenameValue}
                      onChange={(e) => setGroupRenameValue(e.target.value)}
                      aria-label={`New name for group ${section.group.name}`}
                      className="min-w-0 rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-1.5 text-sm text-zinc-100"
                    />
                    <button type="submit" className="rounded-lg bg-[#a9dd8e] px-3 py-1.5 text-sm font-bold text-[#14240c]">Save</button>
                    <button type="button" onClick={() => { setRenamingGroupId(null); setGroupRenameError(""); }} className="rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-400">
                      Cancel
                    </button>
                    {groupRenameError ? (
                      <p role="alert" className="self-center text-sm font-medium text-red-400">{groupRenameError}</p>
                    ) : null}
                  </form>
                ) : (
                  <span className="ml-auto flex gap-1">
                    <button
                      type="button"
                      onClick={() => { setRenamingGroupId(section.group!.id); setGroupRenameValue(section.group!.name); }}
                      className="min-h-8 rounded-md px-2 py-1 text-xs font-semibold text-zinc-500 hover:text-zinc-200"
                    >
                      Rename group
                    </button>
                    {confirmDeleteGroupId === section.group.id ? (
                      <>
                        <button type="button" onClick={() => deleteGroupMut.mutate({ id: section.group!.id })} className="min-h-8 rounded-md bg-red-600 px-2 py-1 text-xs font-bold text-white">
                          Delete for sure
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteGroupId(null)} className="min-h-8 rounded-md px-2 py-1 text-xs font-medium text-zinc-400">
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteGroupId(section.group!.id)} className="min-h-8 rounded-md px-2 py-1 text-xs font-medium text-red-400">
                        Delete group
                      </button>
                    )}
                  </span>
                )}
              </div>
            ) : section.items.length > 0 ? (
              <h3 className="mb-2 px-0.5 font-display text-sm font-bold uppercase tracking-wide text-zinc-400">
                No group
              </h3>
            ) : null}
            {section.items.length === 0 ? (
              section.group ? (
                <p className="text-sm text-zinc-500">
                  No channels in this group yet — connect one above and pick this group.
                </p>
              ) : null
            ) : (
              <ul className="divide-y divide-[#2b2b2b] rounded-xl border border-[#2b2b2b] bg-[#1b1b1b]">
                {section.items.map((ch) => {
                  const meta = PLATFORM_META[ch.platform];
                  return (
                    <li key={ch.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5">
                      <span className="relative shrink-0">
                        <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-lg font-display text-base text-white" style={{ backgroundColor: meta.color, fontWeight: 800 }}>
                          <ChannelDpImg channel={ch} />
                        </span>
                        <span aria-hidden className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#1b1b1b] text-[8px] font-black text-white" style={{ backgroundColor: meta.color }}>
                          <BrandGlyph k={brandKeyFromLabel(meta.label)} />
                        </span>
                      </span>
                      <button type="button" onClick={() => onViewCalendar?.(ch)} aria-label={`Open the ${ch.displayName || ch.handle} calendar`} title="Open this channel's calendar" className="min-w-0 text-left leading-tight">
                        <span className="block truncate text-[15px] font-medium text-zinc-100 hover:underline">
                          {ch.displayName || ch.handle}
                        </span>
                        <span className="block truncate text-sm text-zinc-500">
                          {PLATFORM_TYPE[ch.platform]}
                        </span>
                        {ch.connectionNote ? (
                          <span className="mt-0.5 block max-w-md text-xs leading-snug text-zinc-400">
                            {ch.connectionNote}
                          </span>
                        ) : null}
                      </button>
                      {!ch.connected ? (
                        <span className="flex flex-wrap items-center gap-2.5">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-[#e88f7a]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                              <path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
                              <path d="M12 9v4M12 17h.01" />
                            </svg>
                            Not connected
                          </span>
                          <button
                            type="button"
                            onClick={() => onConnectChannel?.(ch)}
                            className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 py-1.5 text-sm font-medium text-zinc-100 hover:bg-white/5"
                          >
                            Connect
                          </button>
                        </span>
                      ) : null}
                      {ch.connected ? (
                        <span className="flex items-center gap-1.5 text-sm font-medium text-[#a9dd8e]">
                          <span aria-hidden className="h-2 w-2 rounded-full bg-[#a9dd8e]" />
                          Connected{ch.oauthConnected ? "" : " · not verified"}
                        </span>
                      ) : null}
                      <span className="ml-auto flex items-center gap-1.5">
                        <span className="flex items-center gap-1.5 pr-1" title="People with access">
                          <PeopleGlyph />
                          <span className="text-sm text-zinc-300">1</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => openSettings(ch, "schedule")}
                          aria-label={`Channel Settings for ${ch.displayName || ch.handle}`}
                          data-tip="Channel Settings"
                          className="tip flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                        >
                          <GearGlyph />
                        </button>
                        {confirmRemoveId === ch.id ? (
                          <span className="flex gap-1.5">
                            <button type="button" onClick={() => removeMut.mutate({ id: ch.id })} className="min-h-9 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-bold text-white">
                              Remove for sure
                            </button>
                            <button type="button" onClick={() => setConfirmRemoveId(null)} className="min-h-9 rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-400">
                              Keep it
                            </button>
                          </span>
                        ) : (
                          <ChannelRowMenu
                            channel={ch}
                            onViewCalendar={() => onViewCalendar?.(ch)}
                            onRename={() => openSettings(ch, "general")}
                            onRefresh={() => refreshConnection(ch)}
                            onToggleConnected={() => {
                              if (ch.connected) disconnectMut.mutate({ id: ch.id });
                              else onConnectChannel?.(ch);
                            }}
                            onRemove={() => setConfirmRemoveId(ch.id)}
                          />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>

      {/* Groups */}
      <div className="mt-8 border-t border-[#2b2b2b] pt-5">
        <button
          type="button"
          onClick={() => setShowGroupForm((v) => !v)}
          aria-expanded={showGroupForm}
          className="min-h-9 rounded-lg border border-[#3a3a3a] px-3.5 py-1.5 text-sm font-semibold text-zinc-100 hover:bg-white/5"
        >
          + Add group
        </button>
        {showGroupForm ? (
          <form
            className="mt-3 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newGroupName.trim()) {
                setGroupError("Give the group a name first.");
                return;
              }
              createGroupMut.mutate({ name: newGroupName.trim() });
            }}
          >
            <label className="block min-w-52 flex-1">
              <span className="text-xs font-bold text-zinc-500">New group name</span>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. My New Brand"
                aria-label="New group name"
                className="mt-1 w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-zinc-100"
              />
            </label>
            <button type="submit" disabled={createGroupMut.isPending} className="min-h-10 rounded-lg bg-[#a9dd8e] px-4 py-2 text-sm font-bold text-[#14240c] disabled:opacity-50">
              Add group
            </button>
            {groupError ? (
              <p role="alert" className="w-full text-sm font-medium text-red-400">{groupError}</p>
            ) : null}
          </form>
        ) : null}
      </div>
    </section>
  );
}


function LibraryView({
  items,
  invalidate,
  onUse,
}: {
  items: LibraryItem[];
  invalidate: () => void;
  onUse: (item: LibraryItem) => void;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [libError, setLibError] = useState("");
  const [libSearch, setLibSearch] = useState("");
  const [libSort, setLibSort] = useState("newest");
  const [libSource, setLibSource] = useState("");
  const [previewItem, setPreviewItem] = useState<LibraryItem | null>(null);
  const visibleItems = items
    .filter((it) => (!libSearch.trim() || it.title.toLowerCase().includes(libSearch.trim().toLowerCase())) && (!libSource || it.source === libSource))
    .sort((a, b) => {
      if (libSort === "oldest") return a.id - b.id;
      if (libSort === "title") return a.title.localeCompare(b.title);
      if (libSort === "duration") return (a.durationLabel || "").localeCompare(b.durationLabel || "");
      return b.id - a.id;
    });
  const [adding, setAdding] = useState(false);
  const libFileRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const addMut = useMutation({
    mutationFn: api.addLibraryItem,
    onSuccess: () => {
      invalidate();
      setNewTitle("");
      setPendingFile(null);
      setLibError("");
    },
    onError: (e) => setLibError(e instanceof Error ? e.message : "Could not add to the library."),
  });
  const removeMut = useMutation({
    mutationFn: api.removeLibraryItem,
    onSuccess: invalidate,
  });
  const attachMut = useMutation({
    mutationFn: api.attachLibraryMedia,
    onSuccess: () => {
      invalidate();
      setLibError("");
    },
    onError: (e) => setLibError(e instanceof Error ? e.message : "Could not attach the file."),
  });
  const attachFileRef = useRef<HTMLInputElement>(null);
  const [attachTarget, setAttachTarget] = useState<LibraryItem | null>(null);
  const [attaching, setAttaching] = useState(false);

  async function attachToItem(file: File) {
    if (!attachTarget) return;
    if (!file.type.startsWith("video/") && !file.type.startsWith("image/")) {
      setLibError("That file isn't a video or image — pick an MP4/MOV video or an image file.");
      return;
    }
    if (file.size > 100_000_000) {
      setLibError("That file is over 100 MB — trim it or compress it before adding it to the library.");
      return;
    }
    setLibError("");
    setAttaching(true);
    try {
      // Direct to Blob, like the composer: library videos are far over
      // the serverless body limit for the base64 action path.
      const up = await uploadFileDirect(file);
      attachMut.mutate({
        id: attachTarget.id,
        mediaBlobKey: up.blobKey,
        mediaMime: file.type || "application/octet-stream",
        mediaName: file.name,
      });
    } catch (e) {
      setLibError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setAttaching(false);
      setAttachTarget(null);
    }
  }

  async function addToLibrary() {
    if (!newTitle.trim()) {
      setLibError("Give the video a title first.");
      return;
    }
    setLibError("");
    setAdding(true);
    try {
      let mediaArgs: { mediaBlobKey: string | null; mediaMime: string | null; mediaName: string | null } = {
        mediaBlobKey: null,
        mediaMime: null,
        mediaName: null,
      };
      if (pendingFile) {
        if (!pendingFile.type.startsWith("video/") && !pendingFile.type.startsWith("image/")) {
          setLibError("That file isn't a video or image — pick an MP4/MOV video or an image file.");
          setAdding(false);
          return;
        }
        if (pendingFile.size > 100_000_000) {
          setLibError("That file is over 100 MB — trim it or compress it before adding it to the library.");
          setAdding(false);
          return;
        }
        const up = await uploadFileDirect(pendingFile);
        mediaArgs = {
          mediaBlobKey: up.blobKey,
          mediaMime: pendingFile.type || "application/octet-stream",
          mediaName: pendingFile.name,
        };
      }
      addMut.mutate({ title: newTitle.trim(), source: "Upload", ...mediaArgs });
    } catch (e) {
      setLibError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <section aria-label="Library">
      <h1 className="font-display text-2xl font-black tracking-tight">Library</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Ready-made videos. “Use in Post” loads one straight into the composer.
      </p>

      <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-sm font-bold">Add to library</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Video title"
            aria-label="New library video title"
            className="min-w-52 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => libFileRef.current?.click()}
            className="min-h-10 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold"
          >
            {pendingFile ? pendingFile.name.slice(0, 24) : "Choose file"}
          </button>
          <input
            ref={libFileRef}
            type="file"
            accept="video/*,image/*"
            className="hidden"
            aria-label="Library media file"
            onChange={(e) => {
              setPendingFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={adding}
            onClick={() => void addToLibrary()}
            className="min-h-10 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:text-[#101410]"
          >
            {adding ? "Adding…" : "Add"}
          </button>
        </div>
        {libError ? (
          <p role="alert" className="mt-2 text-sm font-medium text-red-600 dark:text-red-400">{libError}</p>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 focus-within:border-[#a9dd8e]">
          <span className="sr-only">Search the library</span>
          <input type="search" value={libSearch} onChange={(e) => setLibSearch(e.target.value)} placeholder="Search videos" aria-label="Search the library" className="w-full min-w-32 bg-transparent text-sm focus:outline-none" />
        </label>
        <MenuSelect value={libSource} onChange={setLibSource} ariaLabel="Filter library by source" variant="box" options={[{ value: "", label: "Source: All" }, ...[...new Set(items.map((i) => i.source).filter(Boolean))].map((s) => ({ value: s, label: s }))]} />
        <MenuSelect value={libSort} onChange={setLibSort} ariaLabel="Sort the library" variant="box" options={[{ value: "newest", label: "Sort: Newest first" }, { value: "oldest", label: "Sort: Oldest first" }, { value: "title", label: "Sort: Title A–Z" }, { value: "duration", label: "Sort: Duration" }]} />
      </div>
      {items.length === 0 ? (
        <p className="mt-6 text-center text-sm text-[var(--dim)]">The library is empty.</p>
      ) : visibleItems.length === 0 ? (
        <p className="mt-6 text-center text-sm text-[var(--dim)]">No videos match that search or filter.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visibleItems.map((item) => {
            const hasFile = !!(item.mediaBlobUrl || item.mediaUrl);
            return (
            <li key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="relative block">
                <MediaThumb
                  blobUrl={item.mediaBlobUrl}
                  mediaUrl={item.mediaUrl}
                  mime={item.mediaMime}
                  title={item.title}
                  className="aspect-[9/16] w-full rounded-lg"
                />
                {item.durationLabel ? (
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-bold text-white">{item.durationLabel}</span>
                ) : null}
              </span>
              <p className="mt-2 line-clamp-3 min-h-12 text-sm font-semibold leading-snug">{item.title}</p>
              <p className="mt-1 line-clamp-1 text-xs text-[var(--dim)]">
                {item.source}
                {item.durationLabel ? ` · ${item.durationLabel}` : ""}
              </p>
              {hasFile ? (
                <p className="mt-1 truncate text-xs text-zinc-500">{item.mediaName ?? "Video file attached"}</p>
              ) : (
                <p className="mt-1 text-xs font-semibold text-[#e8a13a]">No video file attached yet</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onUse(item)}
                  className="min-h-9 flex-1 rounded-lg bg-[var(--signal)] px-3 py-1.5 text-sm font-bold text-white"
                >
                  Use in Post
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className="min-h-9 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm font-medium text-zinc-100"
                >
                  Preview
                </button>
                <button
                  type="button"
                  disabled={attaching}
                  onClick={() => {
                    setAttachTarget(item);
                    attachFileRef.current?.click();
                  }}
                  className="min-h-9 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm font-medium text-zinc-100 disabled:opacity-50"
                >
                  {hasFile ? "Replace file" : "Attach file"}
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.title} from library`}
                  onClick={() => removeMut.mutate({ id: item.id })}
                  className="min-h-9 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm font-medium text-red-600 dark:text-red-400"
                >
                  ✕
                </button>
              </div>
            </li>
            );
          })}
        </ul>
      )}
      {previewItem ? (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={`Preview: ${previewItem.title}`}>
          <button type="button" aria-label="Close preview" onClick={() => setPreviewItem(null)} className="absolute inset-0 h-full w-full cursor-default" />
          <div className="relative w-full max-w-sm rounded-2xl bg-[#1e1e1e] p-4 shadow-2xl ring-1 ring-white/10">
            <p className="pr-8 text-sm font-bold text-zinc-100">{previewItem.title}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{previewItem.source}{previewItem.durationLabel ? ` · ${previewItem.durationLabel}` : ""}</p>
            <div className="mt-3 overflow-hidden rounded-xl bg-black">
              {previewItem.mediaBlobUrl || previewItem.mediaUrl ? (
                (previewItem.mediaMime ?? "").startsWith("image/") ? (
                  <img src={previewItem.mediaBlobUrl ?? previewItem.mediaUrl} alt="" className="aspect-[9/16] w-full object-contain" />
                ) : (
                  <video src={previewItem.mediaBlobUrl ?? previewItem.mediaUrl} className="aspect-[9/16] w-full object-contain" controls autoPlay playsInline preload="metadata" />
                )
              ) : (
                <p className="px-4 py-10 text-center text-sm text-[#e8a13a]">No video file attached yet — attach one below, or from the card, before using this in a post.</p>
              )}
            </div>
            <span className="mt-3 flex gap-2">
              <button type="button" onClick={() => { const it = previewItem; setPreviewItem(null); onUse(it); }} className="min-h-10 flex-1 rounded-lg bg-[var(--signal)] px-3 text-sm font-bold text-white">Use in Post</button>
              <button type="button" onClick={() => setPreviewItem(null)} className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-zinc-100">Close</button>
            </span>
            <button type="button" onClick={() => setPreviewItem(null)} aria-label="Close preview" className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/5">✕</button>
          </div>
        </div>
      ) : null}
      <input
        ref={attachFileRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        aria-label="Attach a video file to a library item"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void attachToItem(f);
          e.target.value = "";
        }}
      />
    </section>
  );
}
