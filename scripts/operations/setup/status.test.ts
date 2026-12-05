// scripts/operations/setup/status.test.ts — pnpm test scripts/operations/setup
// pnpm ops setup status の判定(./lib.status.ts): 出るセットアップ定義(always・選んだ実装・開いた機能)・出ないセットアップ定義・任意のセットアップ定義(need が空)・一部だけの欠け・after の順・値を出さない形。
import assert from "node:assert/strict";
import { test } from "node:test";

import { serviceStatuses, judgeFile, needOf, orderByAfter, renderStatus, type EnvPresence, type StatusService } from "./lib.status";

const service = (name: string, over: Partial<StatusService> = {}): StatusService => ({
  name,
  title: `${name} のセットアップ定義`,
  need: { backend: [], feature: [], always: false },
  after: [],
  env: [],
  humanOnly: [],
  guide: `docs/setup/services/${name}.md`,
  ...over,
});
const env = (file: string, values: Record<string, string>): EnvPresence => ({ file, isSet: (name) => (values[name] ?? "").trim() !== "" });
const facts = { selection: { auth: "firebase", mail: "resend" }, features: { mypageConnections: true, payment: false } };

test("出るセットアップ定義: always・選んだ実装・開いた機能。どれか 1 つで出る(OR)。合わなければ出ない", () => {
  assert.equal(needOf(service("neon", { need: { backend: [], feature: [], always: true } }), facts), "always");
  assert.equal(needOf(service("resend", { need: { backend: ["mail.resend"], feature: [], always: false } }), facts), "matched");
  assert.equal(needOf(service("sendgrid", { need: { backend: ["mail.sendgrid"], feature: [], always: false } }), facts), "unmatched");
  assert.equal(needOf(service("google", { need: { backend: [], feature: ["mypageConnections"], always: false } }), facts), "matched");
  assert.equal(needOf(service("stripe", { need: { backend: [], feature: ["payment"], always: false } }), facts), "unmatched");
  assert.equal(needOf(service("both", { need: { backend: ["mail.sendgrid"], feature: ["mypageConnections"], always: false } }), facts), "matched");
  assert.equal(needOf(service("line"), facts), "optional");
});

test("出るセットアップ定義は全部入って 済、欠ければ 足りない(欠けた名前だけ)。出ないセットアップ定義は 使わない", () => {
  const resend = service("resend", { env: ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET"] });
  assert.deepEqual(judgeFile(resend, "matched", env(".env", { RESEND_API_KEY: "k", RESEND_WEBHOOK_SECRET: "w" })), { state: "done", missing: [] });
  assert.deepEqual(judgeFile(resend, "matched", env(".env", { RESEND_API_KEY: "k", RESEND_WEBHOOK_SECRET: "  " })), { state: "missing", missing: ["RESEND_WEBHOOK_SECRET"] });
  assert.deepEqual(judgeFile(resend, "always", env(".env", {})), { state: "missing", missing: ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET"] });
  assert.deepEqual(judgeFile(resend, "unmatched", env(".env", {})), { state: "unused", missing: [] });
});

test("任意のセットアップ定義(need が空): どれも無い = 使わない、全部 = 済、一部 = 足りない", () => {
  const line = service("line", { env: ["LINE_LOGIN_CHANNEL_ID", "LINE_LOGIN_CHANNEL_SECRET", "LINE_PROVIDER_ID"] });
  assert.deepEqual(judgeFile(line, "optional", env(".env", {})), { state: "unused", missing: [] });
  assert.deepEqual(judgeFile(line, "optional", env(".env", { LINE_LOGIN_CHANNEL_ID: "1", LINE_LOGIN_CHANNEL_SECRET: "2", LINE_PROVIDER_ID: "3" })), { state: "done", missing: [] });
  assert.deepEqual(judgeFile(line, "optional", env(".env", { LINE_LOGIN_CHANNEL_ID: "1" })), { state: "missing", missing: ["LINE_LOGIN_CHANNEL_SECRET", "LINE_PROVIDER_ID"] });
});

test("after の順: 先のセットアップ定義を先に、同じ段は名前の順、無いセットアップ定義を指す after は飛ばし、輪は名前の順で最後", () => {
  const names = (list: StatusService[]) => orderByAfter(list).map((c) => c.name);
  assert.deepEqual(names([service("x", { after: ["appBaseUrl"] }), service("neon"), service("appBaseUrl"), service("google", { after: ["appBaseUrl"] })]), ["appBaseUrl", "google", "neon", "x"]);
  assert.deepEqual(names([service("a", { after: ["missing"] }), service("b")]), ["a", "b"]);
  assert.deepEqual(names([service("p", { after: ["q"] }), service("q", { after: ["p"] }), service("r")]), ["r", "p", "q"]);
});

test("ファイルごとの行と --json の形。値は出ない(受け取っていない)", () => {
  const services = [service("neon", { need: { backend: [], feature: [], always: true }, env: ["DATABASE_URL"], humanOnly: ["login"] }), service("x", { env: ["X_OAUTH2_CLIENT_ID"], after: ["neon"] })];
  const statuses = serviceStatuses(services, facts, [env(".env.development", { DATABASE_URL: "postgresql://secret-value" }), env(".env.production", {})]);
  assert.deepEqual(statuses[0].files, { ".env.development": { state: "done", missing: [] }, ".env.production": { state: "missing", missing: ["DATABASE_URL"] } });
  assert.deepEqual(statuses[1].files[".env.development"], { state: "unused", missing: [] });
  const text = renderStatus(statuses).join("\n");
  assert.match(text, /^neon {2}neon のセットアップ定義 {2}\(人: login\) {2}docs\/setup\/services\/neon\.md$/m);
  assert.match(text, /^ {2}\.env\.production: 足りない DATABASE_URL$/m);
  assert.match(text, /^x {2}x のセットアップ定義 {2}\(after: neon\)/m);
  assert.doesNotMatch(text + JSON.stringify(statuses), /secret-value/);
});
