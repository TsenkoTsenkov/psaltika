/**
 * Notices a new release while the page is open. index.html is never cached, so asking
 * for it shows which build is live; if it is not ours, reload by itself only when the page
 * comes back after a long time in the background (a results screen from minutes ago is
 * not lost), otherwise offer a button. The open tab and a lesson in progress survive a
 * reload either way.
 */
import { entryScript } from "../core/version";

const EVERY_MS = 10 * 60 * 1000;
/** Away at least this long: the page reloads by itself on return. */
const AWAY_MS = 30 * 60 * 1000;

function mine(): string | null {
  return document.querySelector('script[type="module"][src]')?.getAttribute("src") ?? null;
}

async function live(): Promise<string | null> {
  try {
    const r = await fetch(new URL("./", location.href), { cache: "no-store" });
    return r.ok ? entryScript(await r.text()) : null;
  } catch {
    return null; // offline: keep the build we have
  }
}

function offer(): void {
  if (document.getElementById("update")) return;
  const box = document.createElement("div");
  box.id = "update";
  box.className = "note update";
  box.append("Има нова версия на приложението. ");
  const b = document.createElement("button");
  b.textContent = "Обнови";
  b.onclick = () => location.reload();
  box.append(b);
  document.querySelector(".wrap")?.prepend(box);
}

export function initUpdate(): void {
  if (!import.meta.env.PROD) return;
  const current = mine();
  if (!current) return;
  let checking = false;
  const check = async (reloadNow: boolean): Promise<void> => {
    if (checking || document.hidden) return;
    checking = true;
    const v = await live();
    checking = false;
    if (!v || v === current) return;
    if (reloadNow) location.reload();
    else offer();
  };
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else void check(hiddenAt > 0 && Date.now() - hiddenAt >= AWAY_MS);
  });
  setInterval(() => void check(false), EVERY_MS);
}
