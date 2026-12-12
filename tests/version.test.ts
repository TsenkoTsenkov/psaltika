import { describe, expect, it } from "vitest";
import { entryScript } from "../src/core/version";

describe("entryScript", () => {
  it("finds the module entry Vite writes", () => {
    const html = `<head><script>var x</script>\n  <script type="module" crossorigin src="./assets/index-Bz6NtB1e.js"></script>\n<link rel="stylesheet" href="./assets/index.css"></head>`;
    expect(entryScript(html)).toBe("./assets/index-Bz6NtB1e.js");
  });
  it("tells builds apart", () => {
    const a = `<script type="module" src="./assets/index-a.js"></script>`;
    const b = `<script type="module" src="./assets/index-b.js"></script>`;
    expect(entryScript(a)).not.toBe(entryScript(b));
  });
  it("returns null without a module script", () => {
    expect(entryScript(`<script src="x.js"></script>`)).toBeNull();
  });
});
