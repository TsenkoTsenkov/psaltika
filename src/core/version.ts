/**
 * Which build a page belongs to. Vite names the entry script after a hash of its
 * contents, so the script's src in index.html changes with every release.
 */
export function entryScript(html: string): string | null {
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\btype\s*=\s*["']?module\b/i.test(tag)) continue;
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (src) return src[1];
  }
  return null;
}
