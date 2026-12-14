/**
 * Sends anonymous usage events (src/core/telemetry.ts) to /api/events on the site itself.
 * Off when the singer turns it off in the settings, on http (the dev server, the browser
 * tests' preview) and in automated browsers. Failures are silent: the app never waits for it.
 */
import { BATCH, errorSummary, EventQueue, newId } from "../core/telemetry";
import { LS, S } from "./state";

const FLUSH_MS = 30_000;
/** The server accepts a key once it is a few seconds old. */
const KEY_AGE_MS = 4_000;

const queue = new EventQueue();
const rand = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));
let uid = "";
let sid = "";
let key: { k: string; got: number } | null = null;
let keyLoading: Promise<void> | null = null;
let sending = false;
const started = Date.now();

const allowed = (): boolean => S.stats && location.protocol === "https:" && !navigator.webdriver;

/** Record one event; it is sent with the next batch. */
export function track(k: string, d: Record<string, unknown> = {}): void {
  if (!allowed()) return;
  queue.push(k, d);
  if (queue.size >= BATCH) void flush();
}

function loadKey(): Promise<void> {
  keyLoading ??= fetch("api/hello", { cache: "no-store", credentials: "omit" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { k?: string } | null) => {
      if (j?.k) key = { k: j.k, got: Date.now() };
    })
    .catch(() => undefined)
    .finally(() => (keyLoading = null));
  return keyLoading;
}

async function flush(leaving = false): Promise<void> {
  if (!allowed()) {
    queue.clear();
    return;
  }
  if (sending || !queue.size) return;
  if (!key) {
    if (leaving) return;
    await loadKey();
    if (!key) return;
  }
  if (Date.now() - key.got < KEY_AGE_MS) return;
  sending = true;
  const batch = queue.take();
  try {
    const r = await fetch("api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ k: key.k, u: uid, s: sid, e: batch }),
      keepalive: true,
      credentials: "omit",
    });
    // 403: the key ran out (a tab open for days); fetch a new one next time
    if (r.status === 403) key = null;
    if (!r.ok && r.status >= 500) queue.requeue(batch);
  } catch {
    if (!leaving) queue.requeue(batch);
  } finally {
    sending = false;
  }
}

/** Stop sending and drop what was not sent yet (the setting was turned off). */
export function statsChanged(): void {
  if (!S.stats) queue.clear();
  else if (allowed()) start();
}

let running = false;
function start(): void {
  if (running) return;
  running = true;
  uid = LS.get("uid", "");
  if (!/^[a-z0-9]{8,32}$/.test(uid)) {
    uid = newId(rand);
    LS.set("uid", uid);
  }
  sid = newId(rand, 12);
  void loadKey();
  setInterval(() => void flush(), FLUSH_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void flush(true);
  });
  addEventListener("pagehide", () => {
    queue.push("bye", { sec: Math.round((Date.now() - started) / 1000) });
    void flush(true);
  });
}

export function initTelemetry(info: Record<string, unknown>): void {
  addEventListener("error", (e) => track("err", errorSummary(e.message, `${e.filename}:${e.lineno}:${e.colno}`, e.error?.stack)));
  addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { message?: string; stack?: string } | undefined;
    track("err", errorSummary(r?.message ?? r, "promise", r?.stack));
  });
  if (!allowed()) return;
  start();
  const mm = (q: string): boolean => matchMedia(q).matches;
  track("open", {
    ...info,
    ua: navigator.userAgent.slice(0, 200),
    lang: navigator.language,
    screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
    touch: mm("(pointer: coarse)"),
    app: mm("(display-mode: standalone)"),
    ref: document.referrer ? new URL(document.referrer).host : "",
    ni: Math.round(S.ni * 10) / 10,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

/** A microphone that would not open: which tab, and the browser's reason. */
export function trackMic(where: string, e: unknown): void {
  const x = e as { name?: string; message?: string } | undefined;
  track("mic", { where, e: x?.name || String(e), m: String(x?.message ?? "").slice(0, 160) });
}
