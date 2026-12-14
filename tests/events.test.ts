import { createRequire } from "node:module";
import { beforeEach, describe, expect, it } from "vitest";

/** The usage-events Lambda (infra/events.cjs), with DynamoDB replaced by a map. */
const require = createRequire(import.meta.url);
process.env.SECRET = "s3cr3t-stack-id";
process.env.TABLE = "events";
process.env.MAX_DAY = "100";
const fn = require("../infra/events.cjs") as {
  db: { send(c: { input: Record<string, unknown> }): Promise<unknown> };
  handler(q: unknown): Promise<{ statusCode: number; body: string }>;
};

type Cmd = { input: Record<string, any> };
let counters: Map<string, number>;
let written: Record<string, any>[];
beforeEach(() => {
  counters = new Map();
  written = [];
  fn.db = {
    async send(c: Cmd) {
      const i = c.input;
      if (i.RequestItems) {
        for (const w of i.RequestItems.events) written.push(w.PutRequest.Item);
        return { UnprocessedItems: {} };
      }
      const k = i.Key.u.S as string;
      const n = counters.get(k) ?? 0;
      if (n >= +i.ExpressionAttributeValues[":m"].N) throw Object.assign(new Error("full"), { name: "ConditionalCheckFailedException" });
      counters.set(k, n + +i.ExpressionAttributeValues[":n"].N);
      return {};
    },
  };
});

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const H = {
  "x-psaltika-secret": "s3cr3t-stack-id",
  "user-agent": UA,
  origin: "https://example.cloudfront.net",
  "sec-fetch-site": "same-origin",
  "content-type": "application/json",
  "cloudfront-viewer-country": "BG",
  "cloudfront-viewer-address": "203.0.113.9:51234",
};
const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = H) => ({
  headers,
  rawPath: path,
  requestContext: { http: { method } },
  body: body === undefined ? undefined : typeof body == "string" ? body : JSON.stringify(body),
  isBase64Encoded: false,
});
async function key(ageMs = 5000): Promise<string> {
  const real = Date.now;
  Date.now = () => real() - ageMs;
  try {
    const r = await fn.handler(req("GET", "/api/hello"));
    return JSON.parse(r.body).k as string;
  } finally {
    Date.now = real;
  }
}
const batch = (k: string, n = 2, u = "abcdefgh12345678") => ({
  k,
  u,
  s: "sess12345678",
  e: Array.from({ length: n }, (_, i) => ({ k: "take", n: i, at: Date.now() - 1000, d: { pct: 80 + i } })),
});

describe("usage events function", () => {
  it("stores a batch from the site", async () => {
    const r = await fn.handler(req("POST", "/api/events", batch(await key())));
    expect(r.statusCode).toBe(204);
    expect(written).toHaveLength(2);
    expect(written[0].u.S).toBe("abcdefgh12345678");
    expect(written[0].k.S).toBe("take");
    expect(JSON.parse(written[1].d.S)).toEqual({ pct: 81 });
    expect(written[0].c.S).toBe("BG");
    // nothing about the address is kept with the events
    expect(JSON.stringify(written)).not.toContain("203.0.113");
  });

  it("answers nothing that did not come through CloudFront", async () => {
    const { ["x-psaltika-secret"]: _, ...bare } = H;
    expect((await fn.handler(req("GET", "/api/hello", undefined, bare))).statusCode).toBe(403);
    expect((await fn.handler(req("GET", "/api/hello", undefined, { ...H, "x-psaltika-secret": "guess-guess-guess" }))).statusCode).toBe(403);
  });

  it("quietly drops scripts and crawlers", async () => {
    for (const ua of ["curl/8.5", "python-requests/2.31", "Mozilla/5.0 HeadlessChrome/120", "Googlebot/2.1", ""]) {
      const r = await fn.handler(req("POST", "/api/events", batch(await key()), { ...H, "user-agent": ua }));
      expect(r.statusCode).toBe(204);
    }
    expect(written).toHaveLength(0);
  });

  it("needs a key from the site that is a few seconds old and genuine", async () => {
    expect((await fn.handler(req("POST", "/api/events", batch(await key(500))))).statusCode).toBe(403);
    expect((await fn.handler(req("POST", "/api/events", batch(await key(3 * 864e5))))).statusCode).toBe(403);
    const forged = Date.now().toString(36) + ".AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    expect((await fn.handler(req("POST", "/api/events", batch(forged)))).statusCode).toBe(403);
    expect(written).toHaveLength(0);
  });

  it("refuses requests from other sites and malformed batches", async () => {
    const k = await key();
    expect((await fn.handler(req("POST", "/api/events", batch(k), { ...H, "sec-fetch-site": "cross-site" }))).statusCode).toBe(403);
    expect((await fn.handler(req("POST", "/api/events", batch(k), { ...H, "content-type": "text/plain" }))).statusCode).toBe(415);
    expect((await fn.handler(req("POST", "/api/events", "{oops"))).statusCode).toBe(400);
    expect((await fn.handler(req("POST", "/api/events", { ...batch(k), u: "Robert'); DROP" }))).statusCode).toBe(400);
    expect((await fn.handler(req("POST", "/api/events", batch(k, 51)))).statusCode).toBe(400);
    expect((await fn.handler(req("POST", "/api/events", "x".repeat(17000)))).statusCode).toBe(413);
    expect(written).toHaveLength(0);
  });

  it("stops storing once the daily limit is reached", async () => {
    const k = await key();
    let last = 0;
    for (let i = 0; i < 4; i++) last = (await fn.handler(req("POST", "/api/events", batch(k, 40, "user" + i + "abcdefgh")))).statusCode;
    // MAX_DAY = 100: the first three batches (120) pass the check one by one, the fourth is refused
    expect(last).toBe(429);
    expect(written.length).toBeLessThanOrEqual(120);
  });
});
