import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

// The same security headers CloudFront sends (infra/psaltika.yml), so that the
// browser tests run under the production Content-Security-Policy.
const headers = JSON.parse(readFileSync(new URL("./infra/headers.json", import.meta.url), "utf8")) as Record<string, string>;

export default defineConfig({
  base: "./",
  // no inlined assets: the Content-Security-Policy allows fonts from the site only, not data: URIs
  build: { target: "es2022", sourcemap: true, assetsInlineLimit: 0 },
  worker: { format: "es" },
  preview: { headers },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60000 },
});
