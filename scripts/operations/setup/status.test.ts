// scripts/operations/setup/status.test.ts — pnpm test scripts/operations/setup
// pnpm ops setup status の判定(./lib.status.ts): 出る札(always・選んだ実装・開いた機能)・出ない札・任意の札(need が空)・一部だけの欠け・after の順・値を出さない形。
import assert from "node:assert/strict";
import { test } from "node:test";

import { cardStatuses, judgeFile, needOf, orderByAfter, renderStatus, type EnvPresence, type StatusCard } from "./lib.status";

const card = (name: string, over: Partial<StatusCard> = {}): StatusCard => ({
  name,
  title: `${name} の札`,
  need: { backend: [], feature: [], always: false },
  after: [],
  env: [],
  humanOnly: [],
  guide: `docs/setup/services/${name}.md`,
  ...over,
});
const env = (file: string, values: Record<string, string>): EnvPresence => ({ file, isSet: (name) => (values[name] ?? "").trim() !== "" });
const facts = { selection: { auth: "firebase", mail: "resend" }, features: { mypageConnections: true, payment: false } };

test("出る札: always・選んだ実装・開いた機能。どれか 1 つで出る(OR)。合わなければ出ない", () => {
  assert.equal(needOf(card("neon", { need: { backend: [], feature: [], always: true } }), facts), "always");
  assert.equal(needOf(card("resend", { need: { backend: ["mail.resend"], feature: [], always: false } }), facts), "matched");
  assert.equal(needOf(card("sendgrid", { need: { backend: ["mail.sendgrid"], feature: [], always: false } }), facts), "unmatched");
  assert.equal(needOf(card("google", { need: { backend: [], feature: ["mypageConnections"], always: false } }), facts), "matched");
  assert.equal(needOf(card("stripe", { need: { backend: [], feature: ["payment"], always: false } }), facts), "unmatched");
  assert.equal(needOf(card("both", { need: { backend: ["mail.sendgrid"], feature: ["mypageConnections"], always: false } }), facts), "matched");
  assert.equal(needOf(card("line"), facts), "optional");
});

test("出る札は全部入って 済、欠ければ 足りない(欠けた名前だけ)。出ない札は 使わない", () => {
  const resend = card("resend", { env: ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET"] });
  assert.deepEqual(judgeFile(resend, "matched", env(".env", { RESEND_API_KEY: "k", RESEND_WEBHOOK_SECRET: "w" })), { state: "done", missing: [] });
  assert.deepEqual(judgeFile(resend, "matched", env(".env", { RESEND_API_KEY: "k", RESEND_WEBHOOK_SECRET: "  " })), { state: "missing", missing: ["RESEND_WEBHOOK_SECRET"] });
  assert.deepEqual(judgeFile(resend, "always", env(".env", {})), { state: "missing", missing: ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET"] });
  assert.deepEqual(judgeFile(resend, "unmatched", env(".env", {})), { state: "unused", missing: [] });
});

test("任意の札(need が空): どれも無い = 使わない、全部 = 済、一部 = 足りない", () => {
  const line = card("line", { env: ["LINE_LOGIN_CHANNEL_ID", "LINE_LOGIN_CHANNEL_SECRET", "LINE_PROVIDER_ID"] });
  assert.deepEqual(judgeFile(line, "optional", env(".env", {})), { state: "unused", missing: [] });
  assert.deepEqual(judgeFile(line, "optional", env(".env", { LINE_LOGIN_CHANNEL_ID: "1", LINE_LOGIN_CHANNEL_SECRET: "2", LINE_PROVIDER_ID: "3" })), { state: "done", missing: [] });
  assert.deepEqual(judgeFile(line, "optional", env(".env", { LINE_LOGIN_CHANNEL_ID: "1" })), { state: "missing", missing: ["LINE_LOGIN_CHANNEL_SECRET", "LINE_PROVIDER_ID"] });
});

test("after の順: 先の札を先に、同じ段は名前の順、無い札を指す after は飛ばし、輪は名前の順で最後", () => {
  const names = (list: StatusCard[]) => orderByAfter(list).map((c) => c.name);
  assert.deepEqual(names([card("x", { after: ["appBaseUrl"] }), card("neon"), card("appBaseUrl"), card("google", { after: ["appBaseUrl"] })]), ["appBaseUrl", "google", "neon", "x"]);
  assert.deepEqual(names([card("a", { after: ["missing"] }), card("b")]), ["a", "b"]);
  assert.deepEqual(names([card("p", { after: ["q"] }), card("q", { after: ["p"] }), card("r")]), ["r", "p", "q"]);
});

test("ファイルごとの行と --json の形。値は出ない(受け取っていない)", () => {
  const cards = [card("neon", { need: { backend: [], feature: [], always: true }, env: ["DATABASE_URL"], humanOnly: ["login"] }), card("x", { env: ["X_OAUTH2_CLIENT_ID"], after: ["neon"] })];
  const statuses = cardStatuses(cards, facts, [env(".env.development", { DATABASE_URL: "postgresql://secret-value" }), env(".env.production", {})]);
  assert.deepEqual(statuses[0].files, { ".env.development": { state: "done", missing: [] }, ".env.production": { state: "missing", missing: ["DATABASE_URL"] } });
  assert.deepEqual(statuses[1].files[".env.development"], { state: "unused", missing: [] });
  const text = renderStatus(statuses).join("\n");
  assert.match(text, /^neon {2}neon の札 {2}\(人: login\) {2}docs\/setup\/services\/neon\.md$/m);
  assert.match(text, /^ {2}\.env\.production: 足りない DATABASE_URL$/m);
  assert.match(text, /^x {2}x の札 {2}\(after: neon\)/m);
  assert.doesNotMatch(text + JSON.stringify(statuses), /secret-value/);
});
