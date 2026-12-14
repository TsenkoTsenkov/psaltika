/**
 * Who used the app and how: reads the usage events (infra/events.cjs) from DynamoDB and
 * prints one block per device, newest first.
 *   AWS_PROFILE=psaltika npm run usage                  (last 7 days)
 *   AWS_PROFILE=psaltika npm run usage -- 30            (last 30 days)
 *   AWS_PROFILE=psaltika npm run usage -- 7 --json      (raw events)
 * Table name: stack output EventsTableName (stack "psaltika", or PSALTIKA_STACK).
 */
import { CloudFormationClient, DescribeStacksCommand } from "@aws-sdk/client-cloudformation";
import { DynamoDBClient, ScanCommand, type AttributeValue } from "@aws-sdk/client-dynamodb";

const REGION = process.env.AWS_REGION || "eu-central-1";
const days = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 7);
const asJson = process.argv.includes("--json");
const DEG = ["Ни", "Па", "Ву", "Га", "Ди", "Ке", "Зо"];
const deg = (d: number | null): string => (d == null ? "—" : DEG[((d % 7) + 7) % 7] + (d >= 7 ? "′" : d < 0 ? "₁" : ""));

interface Ev {
  u: string;
  at: string;
  s: string;
  k: string;
  c: string;
  d: Record<string, any>;
}

async function tableName(): Promise<string> {
  if (process.env.EVENTS_TABLE) return process.env.EVENTS_TABLE;
  const cf = new CloudFormationClient({ region: REGION });
  const out = await cf.send(new DescribeStacksCommand({ StackName: process.env.PSALTIKA_STACK || "psaltika" }));
  const v = out.Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === "EventsTableName")?.OutputValue;
  if (!v) throw new Error("the stack has no EventsTableName output: update it from infra/psaltika.yml");
  return v;
}

async function load(): Promise<Ev[]> {
  const db = new DynamoDBClient({ region: REGION });
  const TableName = await tableName();
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const out: Ev[] = [];
  let start: Record<string, AttributeValue> | undefined;
  do {
    const r = await db.send(new ScanCommand({ TableName, ExclusiveStartKey: start }));
    for (const it of r.Items ?? []) {
      const u = it.u?.S ?? "";
      const t = it.t?.S ?? "";
      if (u.startsWith("cap#") || t < since) continue;
      let d: Record<string, any> = {};
      try {
        d = JSON.parse(it.d?.S ?? "{}");
      } catch {
        d = { raw: it.d?.S };
      }
      out.push({ u, at: t.slice(0, 24), s: it.s?.S ?? "", k: it.k?.S ?? "", c: it.c?.S ?? "", d });
    }
    start = r.LastEvaluatedKey;
  } while (start);
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

const local = (iso: string): string =>
  new Date(iso).toLocaleString("bg-BG", { timeZone: "Europe/Sofia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function describe(e: Ev): string {
  const d = e.d;
  const miss = (m: any[] | undefined): string =>
    m && m.length ? " · грешни: " + m.map(([g, s, c, o]: any[]) => `${deg(g)}${o ? (o < 0 ? "↓8" : "↑8") : s != null && s !== g ? "→" + deg(s) : c != null ? (c > 0 ? "+" : "") + c : "?"}`).join(" ") : "";
  switch (e.k) {
    case "open":
      return `отвори (${d.touch ? "телефон" : "компютър"}, ${String(d.ua).match(/(iPhone|iPad|Android|Windows|Mac OS X|Linux)/)?.[1] ?? "?"}, ${String(d.ua).match(/(Edg|Firefox|CriOS|Chrome|Safari)\//)?.[1] ?? "?"}, Ни ${d.ni} Hz, раздел ${d.tab}, версия ${d.v})`;
    case "tab":
      return `раздел ${d.t}`;
    case "take":
      return `${d.mode} «${d.ex}» ${d.pct ?? "—"}% · ноти ${d.inTune}/${d.sung} в тон, ${d.octave} в грешна октава${d.drift != null ? `, дрейф ${d.drift} ц` : ""}${d.wobble != null ? `, трептене ${d.wobble} ц` : ""}${miss(d.miss)}`;
    case "lesson":
      return `урок «${d.ex}» свърши: ${d.tries} изпълнения, средно ${d.avg ?? "—"}%, слаби редове: ${d.weak?.length ? d.weak.join(", ") : "няма"}`;
    case "loop":
      return `цикъл «${d.ex}»: ${d.takes} опита, най-добър ${d.best}%, последен ${d.last}%`;
    case "ladder":
      return `стълба «${d.id}»: ${d.direct}/${d.sung} от първия път, ${d.octave} в грешна октава, ${d.sec} s до тона${d.wobble != null ? `, трептене ±${d.wobble} ц, дрейф ${d.drift} ц` : ""}${miss(d.miss)}`;
    case "mic":
      return `МИКРОФОН не тръгна (${d.where}): ${d.e} ${d.m ?? ""}`;
    case "err":
      return `ГРЕШКА: ${d.m} @ ${d.w}`;
    case "bye":
      return `затвори след ${Math.round(d.sec / 60)} мин`;
    default:
      return `${e.k} ${JSON.stringify(d)}`;
  }
}

const evs = await load();
if (asJson) {
  console.log(JSON.stringify(evs, null, 1));
} else if (!evs.length) {
  console.log(`Няма събития за последните ${days} дни.`);
} else {
  const byUser = new Map<string, Ev[]>();
  for (const e of evs) byUser.set(e.u, [...(byUser.get(e.u) ?? []), e]);
  const users = [...byUser.entries()].sort((a, b) => b[1][b[1].length - 1].at.localeCompare(a[1][a[1].length - 1].at));
  console.log(`${evs.length} събития, ${users.length} устройства, последните ${days} дни (часът е български)\n`);
  for (const [u, list] of users) {
    const sessions = new Set(list.map((e) => e.s)).size;
    const takes = list.filter((e) => e.k === "take" || e.k === "ladder").length;
    const errs = list.filter((e) => e.k === "err" || e.k === "mic").length;
    console.log(`■ ${u} (${list[0].c || "?"}) · ${sessions} посещения · ${takes} изпълнения · ${errs} проблема`);
    let s = "";
    for (const e of list) {
      if (e.s !== s) {
        s = e.s;
        console.log(`  — посещение ${local(e.at)}`);
      }
      console.log(`    ${local(e.at).slice(-5)}  ${describe(e)}`);
    }
    console.log("");
  }
}
