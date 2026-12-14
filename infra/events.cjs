// Usage events from the app -> DynamoDB. Inlined in psaltika.yml (a test keeps them equal; max 4096 chars).
const { DynamoDBClient, BatchWriteItemCommand, UpdateItemCommand } = require("@aws-sdk/client-dynamodb");
const c = require("crypto"), E = process.env;
exports.db = new DynamoDBClient({});
const r = (statusCode, b) => ({ statusCode, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: b ? JSON.stringify(b) : "" });
const sig = (s) => c.createHmac("sha256", E.SECRET).update(s).digest("base64url");
const same = (a, b) => typeof a == "string" && a.length == b.length && c.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const BOT = /bot|crawl|spider|slurp|headless|phantom|curl|wget|python|java\/|go-http|okhttp|node|axios|scrapy|lighthouse/i;
const ID = /^[a-z0-9]{8,32}$/;
const S = (v) => ({ S: String(v) }), N = (v) => ({ N: String(v) });
// count n more events under key k; false once the limit m is reached
async function cap(k, n, m, e) {
  try {
    await exports.db.send(new UpdateItemCommand({
      TableName: E.TABLE, Key: { u: S(k), t: S("n") },
      UpdateExpression: "ADD n :n SET e = if_not_exists(e, :e)",
      ConditionExpression: "attribute_not_exists(n) OR n < :m",
      ExpressionAttributeValues: { ":n": N(n), ":m": N(m), ":e": N(e) },
    }));
    return true;
  } catch (x) {
    if (x.name == "ConditionalCheckFailedException") return false;
    throw x;
  }
}
exports.handler = async (q) => {
  const h = q.headers || {}, m = q.requestContext.http.method, p = q.rawPath, now = Date.now();
  // only requests that came through the site's CloudFront carry the secret
  if (!same(h["x-psaltika-secret"], E.SECRET)) return r(403);
  const ua = h["user-agent"] || "";
  if (!ua || BOT.test(ua)) return r(204);
  if (m == "GET" && p == "/api/hello") {
    const t = now.toString(36);
    return r(200, { k: t + "." + sig(t) });
  }
  if (m != "POST" || p != "/api/events") return r(404);
  if (h["sec-fetch-site"] != "same-origin" || !/^https:\/\//.test(h.origin || "")) return r(403);
  if (!/^application\/json/.test(h["content-type"] || "")) return r(415);
  const b = q.isBase64Encoded ? Buffer.from(q.body || "", "base64").toString() : q.body || "";
  if (b.length > 16384) return r(413);
  let j;
  try { j = JSON.parse(b); } catch { return r(400); }
  // a key the site handed out at least 3 s ago and at most 2 days ago
  const [t, s] = String(j.k || "").split("."), age = now - parseInt(t, 36);
  if (!s || !same(s, sig(t)) || !(age >= 3e3 && age < 1728e5)) return r(403);
  if (!ID.test(j.u) || !ID.test(j.s) || !Array.isArray(j.e) || !j.e.length || j.e.length > 50) return r(400);
  const sec = Math.floor(now / 1e3), day = new Date(now).toISOString().slice(0, 10), n = j.e.length;
  const ip = sig("ip" + (h["cloudfront-viewer-address"] || "").replace(/:\d+$/, "")).slice(0, 12);
  for (const [k, lim] of [["all", +E.MAX_DAY || 20000], ["ip#" + ip, 3000], ["u#" + j.u, 1500]])
    if (!(await cap("cap#" + k + "#" + day, n, lim, sec + 172800))) return r(429);
  const cc = String(h["cloudfront-viewer-country"] || "").slice(0, 2);
  const items = j.e.map((e, i) => {
    e = e && typeof e == "object" ? e : {};
    const at = Math.min(now, Math.max(now - 1728e5, Number(e.at) || now));
    return { PutRequest: { Item: {
      u: S(j.u), t: S(new Date(at).toISOString() + "#" + j.s + "#" + (Number.isInteger(e.n) ? e.n : "x" + i)),
      s: S(j.s), k: S(String(e.k || "").slice(0, 24)), d: S(JSON.stringify(e.d ?? {}).slice(0, 2048)), c: S(cc), e: N(sec + 15552000),
    } } };
  });
  for (let i = 0; i < items.length; i += 25) {
    let w = { [E.TABLE]: items.slice(i, i + 25) };
    for (let a = 0; a < 3 && w && Object.keys(w).length; a++) w = (await exports.db.send(new BatchWriteItemCommand({ RequestItems: w }))).UnprocessedItems;
  }
  return r(204);
};
