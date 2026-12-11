import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("hosting", () => {
  it("CloudFront sends the same security headers the browser tests run under", () => {
    const headers = JSON.parse(readFileSync("infra/headers.json", "utf8")) as Record<string, string>;
    const template = readFileSync("infra/psaltika.yml", "utf8");
    for (const v of Object.values(headers)) expect(template).toContain(`"${v}"`);
    // the microphone must stay allowed for the site itself
    expect(headers["Permissions-Policy"]).toContain("microphone=(self)");
  });
});
