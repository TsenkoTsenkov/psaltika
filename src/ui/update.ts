/**
 * Notices a new release while the page is open. index.html is never cached, so asking
 * for it shows which build is live; if it is not ours, reload when that interrupts
 * nothing (the page coming back from the background, where everything was stopped),
 * otherwise offer a button.
 */
import { entryScript } from "../core/version";

const EVERY_MS = 10 * 60 * 1000;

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
  document.addEventListener("visibilitychange", () => void check(true));
  setInterval(() => void check(false), EVERY_MS);
}
