import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The inline code of the events function, as CloudFormation will install it. */
function inlineCode(template: string): string {
  const lines = template.split("\n");
  const at = lines.findIndex((l) => /^\s*ZipFile: \|\s*$/.test(l));
  expect(at).toBeGreaterThan(0);
  const pad = /^(\s*)/.exec(lines[at + 1])![1].length;
  const out: string[] = [];
  for (const l of lines.slice(at + 1)) {
    if (l.trim() && /^(\s*)/.exec(l)![1].length < pad) break;
    out.push(l.slice(pad));
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

describe("hosting", () => {
  it("CloudFront sends the same security headers the browser tests run under", () => {
    const headers = JSON.parse(readFileSync("infra/headers.json", "utf8")) as Record<string, string>;
    const template = readFileSync("infra/psaltika.yml", "utf8");
    for (const v of Object.values(headers)) expect(template).toContain(`"${v}"`);
    // the microphone must stay allowed for the site itself
    expect(headers["Permissions-Policy"]).toContain("microphone=(self)");
  });

  it("the events function in the template is infra/events.cjs, within the inline size limit", () => {
    const code = readFileSync("infra/events.cjs", "utf8");
    expect(inlineCode(readFileSync("infra/psaltika.yml", "utf8"))).toBe(code);
    expect(code.length).toBeLessThanOrEqual(4096);
  });
});
