/**
 * The sung takes, kept between visits in IndexedDB (localStorage is too small for the
 * pitch frames): the most recent MAX takes, oldest first. Takes opened from an exported
 * file are only kept in memory.
 */
import type { TakeRec } from "../core/analysis";

export type Stored = TakeRec & { key?: number; imported?: boolean };

export const MAX_TAKES = 80;
export const TAKES: Stored[] = [];

const DB = "psaltika";
const STORE = "takes";
let db: Promise<IDBDatabase | null> | null = null;
const listeners: ((added: Stored | null) => void)[] = [];

function open(): Promise<IDBDatabase | null> {
  if (db) return db;
  db = new Promise((res) => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: "key", autoIncrement: true });
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
  return db;
}

const done = (rq: IDBRequest | IDBTransaction): Promise<void> =>
  new Promise((res) => {
    if ("oncomplete" in rq) {
      rq.oncomplete = () => res();
      rq.onerror = () => res();
      rq.onabort = () => res();
    } else {
      rq.onsuccess = () => res();
      rq.onerror = () => res();
    }
  });

export const onTakes = (f: (added: Stored | null) => void): void => {
  listeners.push(f);
};
const tell = (t: Stored | null): void => listeners.forEach((f) => f(t));

/** Read the stored takes (once, at start). */
export async function loadTakes(): Promise<void> {
  const d = await open();
  if (!d) return;
  const rows = await new Promise<Stored[]>((res) => {
    try {
      const rq = d.transaction(STORE, "readonly").objectStore(STORE).getAll();
      rq.onsuccess = () => res(rq.result as Stored[]);
      rq.onerror = () => res([]);
    } catch {
      res([]);
    }
  });
  // a take added while the store was being read may already be in the list
  const id = (t: TakeRec): string => `${t.at}|${t.id}|${t.k0}`;
  const known = new Set(TAKES.map(id));
  TAKES.unshift(...rows.filter((r) => !known.has(id(r))));
  TAKES.sort((a, b) => a.at - b.at);
  tell(null);
}

export async function addTake(tk: TakeRec): Promise<void> {
  const t: Stored = tk;
  TAKES.push(t);
  const extra = TAKES.filter((x) => !x.imported).length - MAX_TAKES;
  const gone = extra > 0 ? TAKES.filter((x) => !x.imported).slice(0, extra) : [];
  for (const g of gone) TAKES.splice(TAKES.indexOf(g), 1);
  tell(t);
  const d = await open();
  if (!d) return;
  try {
    const tx = d.transaction(STORE, "readwrite");
    const st = tx.objectStore(STORE);
    const rq = st.add({ ...tk });
    rq.onsuccess = () => (t.key = rq.result as number);
    for (const g of gone) if (g.key != null) st.delete(g.key);
    await done(tx);
  } catch {
    /* storage blocked or full: the take stays for this visit */
  }
}

/** Takes from a file: shown and analysed, not stored. */
export function addImported(list: TakeRec[]): void {
  for (const tk of list) TAKES.push({ ...tk, imported: true });
  tell(null);
}

export async function clearTakes(): Promise<void> {
  TAKES.length = 0;
  tell(null);
  const d = await open();
  if (!d) return;
  try {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    await done(tx);
  } catch {
    /* nothing to clear */
  }
}
