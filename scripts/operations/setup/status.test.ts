// scripts/operations/setup/status.test.ts — pnpm test scripts/operations/setup
// pnpm ops setup status の判定(./lib.status.ts): 出るセットアップ定義(always・選んだ実装・開いた機能)・出ないセットアップ定義・任意のセットアップ定義(need が空)・一部だけの欠け・after の順・値を出さない形。
// 選択表に鍵の無い口(選択表に無い + fill の行)・env の項目の印(optionalIn の注意・publicUrlIn の手元の URL)・本番の足りないで Vercel の 1 行。
import assert from "node:assert/strict";
import { test } from "node:test";

import { judgeFile, missingPorts, needOf, orderByAfter, renderStatus, selectionLines, serviceStatuses, vercelLines, type EnvPresence, type StatusService } from "./lib.status";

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

test("選択表に鍵の無い口: その口の need.backend の定義は「選択表に無い」(使わないと数えない)、口ごとに fill の 1 行", () => {
  const partial = { selection: { mail: "sendgrid" }, features: {}, ports: ["auth", "authClient", "mail"] };
  assert.deepEqual(missingPorts(partial), ["auth", "authClient"]);
  const firebase = service("firebase", { need: { backend: ["auth.firebase"], feature: [], always: false }, env: ["NEXT_PUBLIC_FIREBASE_API_KEY"] });
  assert.equal(needOf(firebase, partial), "unselected");
  assert.equal(needOf(service("resend", { need: { backend: ["mail.resend"], feature: [], always: false } }), partial), "unmatched");
  assert.deepEqual(judgeFile(firebase, "unselected", env(".env.development", { NEXT_PUBLIC_FIREBASE_API_KEY: "k" })), { state: "unselected", missing: [] });
  const lines = selectionLines(partial);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^選択表に口 auth が無い → pnpm workflow backend-selection fill/);
  assert.match(renderStatus(serviceStatuses([firebase], partial, [env(".env.development", {})])).join("\n"), /^ {2}\.env\.development: 選択表に無い$/m);
  assert.deepEqual(selectionLines(facts), []);
});

test("印 optionalIn: その段では無くても 済 で注意を持つ、他の段では足りない。印 publicUrlIn: その段で手元の URL は足りない(値は渡さない)", () => {
  const url = service("appBaseUrl", {
    need: { backend: [], feature: [], always: true },
    env: ["APP_BASE_URL"],
    envMarks: { APP_BASE_URL: { optionalIn: ["production"], publicUrlIn: ["production"], fallback: "設定の baseUrl に落ちる" } },
  });
  const local = (file: string, values: Record<string, string>, locals: string[]): EnvPresence => ({ ...env(file, values), isLocalUrl: (name) => locals.includes(name) });
  assert.deepEqual(judgeFile(url, "always", local(".env.production", {}, [])), { state: "done", missing: [], fallback: ["APP_BASE_URL: 設定の baseUrl に落ちる"] });
  assert.deepEqual(judgeFile(url, "always", local(".env.development", {}, [])), { state: "missing", missing: ["APP_BASE_URL"] });
  assert.deepEqual(judgeFile(url, "always", local(".env.production", { APP_BASE_URL: "v" }, ["APP_BASE_URL"])), { state: "missing", missing: ["APP_BASE_URL"], localUrl: ["APP_BASE_URL"] });
  assert.deepEqual(judgeFile(url, "always", local(".env.development", { APP_BASE_URL: "v" }, ["APP_BASE_URL"])), { state: "done", missing: [] });
  assert.deepEqual(judgeFile(url, "always", local(".env.production", { APP_BASE_URL: "v" }, [])), { state: "done", missing: [] });
  const text = renderStatus(serviceStatuses([url], facts, [local(".env.development", { APP_BASE_URL: "v" }, ["APP_BASE_URL"]), local(".env.production", { APP_BASE_URL: "v" }, ["APP_BASE_URL"])])).join("\n");
  assert.match(text, /^ {2}\.env\.production: 足りない APP_BASE_URL\(手元の URL\)$/m);
  const none = renderStatus(serviceStatuses([url], facts, [local(".env.production", {}, [])])).join("\n");
  assert.match(none, /^ {2}\.env\.production: 済\n {4}注意: APP_BASE_URL: 設定の baseUrl に落ちる$/m);
});

test("本番のファイルに足りない物があれば Vercel の確かめ方 1 行、無ければ出さない", () => {
  const neon = service("neon", { need: { backend: [], feature: [], always: true }, env: ["DATABASE_URL"] });
  const short = serviceStatuses([neon], facts, [env(".env.development", { DATABASE_URL: "d" }), env(".env.production", {})]);
  assert.equal(vercelLines(short).length, 1);
  assert.match(vercelLines(short)[0], /pnpm ops vercel env-ls production/);
  const full = serviceStatuses([neon], facts, [env(".env.development", {}), env(".env.production", { DATABASE_URL: "p" })]);
  assert.deepEqual(vercelLines(full), []);
});
