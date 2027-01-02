// scripts/operations/setup/status.test.ts — pnpm test scripts/operations/setup
// pnpm ops setup status の判定(./lib.status.ts): 出るセットアップ定義(always・選んだ実装・開いた機能)・出ないセットアップ定義・任意のセットアップ定義(need が空)・一部だけの欠け・after の順・値を出さない形。
// 選択表に鍵の無い口(選択表に無い + fill の行)・env の項目の印(optionalIn の注意・publicUrlIn の手元の URL)・見本の値のままの URL・本番の足りないで Vercel の 1 行。
// 箱の表: 区分の順・rows one / each・自動生成(N 件)・利用機能(全機能 / 機能の名前と(無効)/ 任意)・状態の言葉・ホスティングの行・未設定の内訳。
// Vercel の本番の名前(remote): 手元に無い・手元の URL の名前を満たして 設定済み（Vercel）、手元にだけある名前は 手元のみ（デプロイ時に反映）、読めない時の 1 行、読んだ時は確かめ方の行を出さない。
import assert from "node:assert/strict";
import { test } from "node:test";

import { displayWidth } from "../../workflow/init/lib.grid";
import {
  featuresOf,
  judgeFile,
  missingPorts,
  needOf,
  orderByAfter,
  renderStatus,
  selectionLines,
  serviceStatuses,
  tableRows,
  vercelLines,
  vercelReadLines,
  type EnvPresence,
  type StatusCategory,
  type StatusService,
} from "./lib.status";

const service = (name: string, over: Partial<StatusService> = {}): StatusService => ({
  name,
  title: `${name} のセットアップ定義`,
  label: name.toUpperCase(),
  category: "database",
  need: { backend: [], feature: [], always: false },
  after: [],
  env: [],
  humanOnly: [],
  guide: `docs/setup/services/${name}.md`,
  ...over,
});
const env = (file: string, values: Record<string, string>): EnvPresence => ({ file, isSet: (name) => (values[name] ?? "").trim() !== "" });
const facts = { selection: { phoneVerification: "firebase", mail: "resend" }, features: { mypageConnections: true, payment: false }, featureLabels: { mypageConnections: "マイページ: 外部アカウント連携", payment: "決済" } };
const CATEGORIES: StatusCategory[] = [
  { id: "database", label: "データベース", rows: "one" },
  { id: "mail", label: "メール配信", rows: "one" },
  { id: "login", label: "ログイン", rows: "each" },
  { id: "secret", label: "秘密鍵", rows: "one", summary: "generated" },
];
const FILES = [".env.development", ".env.production"];
const linked = { service: "Vercel", linked: true };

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
  const text = renderStatus(statuses, CATEGORIES, linked, FILES).join("\n");
  assert.match(text, /^- データベース NEON\(neon: neon のセットアップ定義\) {2}\(人: login\) {2}docs\/setup\/services\/neon\.md$/m);
  assert.match(text, /^ {2}\.env\.production: 未設定 DATABASE_URL$/m);
  assert.doesNotMatch(text, /^- データベース X/m);
  assert.doesNotMatch(text + JSON.stringify(statuses), /secret-value/);
});

test("選択表に鍵の無い口: その口の need.backend の定義は「選択表に無い」(使わないと数えない)、口ごとに fill の 1 行", () => {
  const partial = { selection: { mail: "sendgrid" }, features: {}, ports: ["phoneVerification", "phoneVerificationClient", "mail"] };
  assert.deepEqual(missingPorts(partial), ["phoneVerification", "phoneVerificationClient"]);
  const firebase = service("firebase", { need: { backend: ["phoneVerification.firebase"], feature: [], always: false }, env: ["NEXT_PUBLIC_FIREBASE_API_KEY"] });
  assert.equal(needOf(firebase, partial), "unselected");
  assert.equal(needOf(service("resend", { need: { backend: ["mail.resend"], feature: [], always: false } }), partial), "unmatched");
  assert.deepEqual(judgeFile(firebase, "unselected", env(".env.development", { NEXT_PUBLIC_FIREBASE_API_KEY: "k" })), { state: "unselected", missing: [] });
  const lines = selectionLines(partial);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^選択表に口 phoneVerification が無い → pnpm workflow backend-selection fill/);
  assert.match(renderStatus(serviceStatuses([firebase], partial, [env(".env.development", {})]), CATEGORIES, linked, [".env.development"]).join("\n"), /^ {2}\.env\.development: 未設定\(選択表に口が無い\)$/m);
  assert.deepEqual(selectionLines(facts), []);
});

test("見本の値: 落ち先か値が見本のままなら足りない(見本の値のまま)。本当の落ち先は今のまま済 + 注意、Vercel にあれば満たす", () => {
  const url = service("appBaseUrl", {
    need: { backend: [], feature: [], always: true },
    env: ["APP_BASE_URL"],
    envMarks: { APP_BASE_URL: { optionalIn: ["production"], publicUrlIn: ["production"], fallback: "設定の baseUrl に落ちる" } },
  });
  const at = (file: string, values: Record<string, string>, over: Partial<EnvPresence>): EnvPresence => ({ ...env(file, values), ...over });
  const yes = () => true;
  const no = () => false;
  const sample = { state: "missing", missing: ["APP_BASE_URL"], sample: ["APP_BASE_URL"] };
  assert.deepEqual(judgeFile(url, "always", at(".env.production", {}, { fallbackIsSample: yes })), sample);
  assert.deepEqual(judgeFile(url, "always", at(".env.production", {}, { fallbackIsSample: no })), { state: "done", missing: [], fallback: ["APP_BASE_URL: 設定の baseUrl に落ちる"] });
  assert.deepEqual(judgeFile(url, "always", at(".env.production", { APP_BASE_URL: "v" }, { fallbackIsSample: yes, isSample: no })), { state: "done", missing: [] }, "値があれば落ち先は見ない");
  assert.deepEqual(judgeFile(url, "always", at(".env.production", { APP_BASE_URL: "v" }, { isSample: yes })), sample);
  assert.deepEqual(judgeFile(url, "always", at(".env.development", { APP_BASE_URL: "v" }, { isSample: yes })), sample);
  for (const values of [{}, { APP_BASE_URL: "v" }] as Record<string, string>[]) {
    assert.deepEqual(judgeFile(url, "always", at(".env.production", values, { fallbackIsSample: yes, isSample: yes, remote: yes })), { state: "done", missing: [], vercel: ["APP_BASE_URL"] });
  }
  const text = renderStatus(serviceStatuses([url], facts, [at(".env.production", {}, { fallbackIsSample: yes })]), CATEGORIES, linked, [".env.production"]).join("\n");
  assert.match(text, /^ {2}\.env\.production: 未設定 APP_BASE_URL\(見本の値のまま\)$/m);
});

test("直していない設定(pendingSettings): その区分の使っている定義は鍵が揃っていても・Vercel にあっても未設定。内訳に 1 回だけ、足りない名前とは分ける", () => {
  const line = "差出人が見本の値のまま → ここを直す";
  const pending = { ...facts, pendingSettings: { mail: [line] } };
  const mail = (name: string) => service(name, { category: "mail", need: { backend: [`mail.${name}`], feature: [], always: false }, env: ["KEY"] });
  const services = [mail("resend"), mail("sendgrid"), service("neon", { need: { backend: [], feature: [], always: true } })];
  const set = FILES.map((file) => env(file, { KEY: "v" }));
  const [neon, resend, sendgrid] = serviceStatuses(services, pending, set);
  assert.deepEqual(resend.files[".env.production"], { state: "missing", missing: [], settings: [line] });
  assert.deepEqual([sendgrid.files[".env.production"], neon.files[".env.production"].state], [{ state: "unused", missing: [] }, "done"], "使っていない定義・ほかの区分はそのまま");
  const row = tableRows([resend, sendgrid], CATEGORIES, FILES)[0];
  assert.deepEqual([row.service, row.cells], ["RESEND", { ".env.development": "未設定", ".env.production": "未設定" }]);
  const text = renderStatus([resend], CATEGORIES, linked, FILES).join("\n");
  assert.equal(text.split(line).length, 2, "設定の行は 1 回だけ");
  assert.doesNotMatch(text, /\.env\.\w+: 未設定/);
  assert.deepEqual(vercelLines([resend], linked), [], "設定だけなら Vercel の確かめ方は出さない");
  const [onVercel] = serviceStatuses([mail("resend")], pending, [{ ...env(".env.production", {}), remote: () => true }]);
  assert.deepEqual(onVercel.files[".env.production"], { state: "missing", missing: [], vercel: ["KEY"], settings: [line] });
  const noKey = serviceStatuses([mail("resend")], pending, [env(".env.production", {})]);
  assert.deepEqual(noKey[0].files[".env.production"], { state: "missing", missing: ["KEY"], settings: [line] });
  assert.match(renderStatus(noKey, CATEGORIES, linked, [".env.production"]).join("\n"), /: 未設定 KEY\n {2}設定: 未設定 差出人/);
  assert.deepEqual(serviceStatuses([mail("resend")], facts, set)[0].files[".env.production"], { state: "done", missing: [] }, "直っていれば今のまま");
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
  const text = renderStatus(serviceStatuses([url], facts, [local(".env.development", { APP_BASE_URL: "v" }, ["APP_BASE_URL"]), local(".env.production", { APP_BASE_URL: "v" }, ["APP_BASE_URL"])]), CATEGORIES, linked, FILES).join("\n");
  assert.match(text, /^ {2}\.env\.production: 未設定 APP_BASE_URL\(手元の URL\)$/m);
  const none = renderStatus(serviceStatuses([url], facts, [local(".env.production", {}, [])]), CATEGORIES, linked, [".env.production"]).join("\n");
  assert.match(none, /^ {2}\.env\.production: 注意: APP_BASE_URL: 設定の baseUrl に落ちる$/m);
});

test("本番のファイルに足りない物があれば Vercel の確かめ方 1 行、無ければ出さない", () => {
  const neon = service("neon", { need: { backend: [], feature: [], always: true }, env: ["DATABASE_URL"] });
  const short = serviceStatuses([neon], facts, [env(".env.development", { DATABASE_URL: "d" }), env(".env.production", {})]);
  assert.equal(vercelLines(short).length, 1);
  assert.match(vercelLines(short)[0], /pnpm ops vercel env-ls production/);
  const full = serviceStatuses([neon], facts, [env(".env.development", {}), env(".env.production", { DATABASE_URL: "p" })]);
  assert.deepEqual(vercelLines(full), []);
});

test("Vercel の本番の名前(remote): 手元に無い・手元の URL の名前を満たし vercel に記録、表は 設定済み（Vercel）。未設定は Vercel にも無い名前だけ", () => {
  const always = { backend: [], feature: [], always: true };
  const storage = service("gcs", { category: "storage", label: "GCS", need: always, env: ["STORAGE_PUBLIC_BUCKET", "STORAGE_PRIVATE_BUCKET"] });
  const url = service("appBaseUrl", { category: "storage", label: "URL", need: always, env: ["APP_BASE_URL"], envMarks: { APP_BASE_URL: { optionalIn: [], publicUrlIn: ["production"], fallback: "" } } });
  const neon = service("neon", { need: always, env: ["DATABASE_URL"] });
  const onVercel = new Set(["STORAGE_PUBLIC_BUCKET", "STORAGE_PRIVATE_BUCKET", "APP_BASE_URL"]);
  const prod: EnvPresence = { ...env(".env.production", { APP_BASE_URL: "v" }), isLocalUrl: (name) => name === "APP_BASE_URL", remote: (name) => onVercel.has(name) };
  assert.deepEqual(judgeFile(storage, "always", prod), { state: "done", missing: [], vercel: ["STORAGE_PUBLIC_BUCKET", "STORAGE_PRIVATE_BUCKET"] });
  assert.deepEqual(judgeFile(url, "always", prod), { state: "done", missing: [], vercel: ["APP_BASE_URL"] }, "手元の URL でも Vercel にあれば満たす");
  assert.deepEqual(judgeFile(neon, "always", prod), { state: "missing", missing: ["DATABASE_URL"] });
  const both: EnvPresence = { ...env(".env.production", { STORAGE_PUBLIC_BUCKET: "p", STORAGE_PRIVATE_BUCKET: "q" }), remote: (name) => onVercel.has(name) };
  assert.deepEqual(judgeFile(storage, "always", both), { state: "done", missing: [] }, "手元にある名前は手元で満たす(vercel に記録しない)");
  const categories: StatusCategory[] = [...CATEGORIES, { id: "storage", label: "ファイル保存", rows: "one" }];
  const statuses = serviceStatuses([storage, url, neon], facts, [env(".env.development", {}), prod]);
  const rows = tableRows(statuses, categories, FILES);
  assert.deepEqual(rows.map((r) => [r.categoryLabel, r.cells[".env.production"]]), [["データベース", "未設定"], ["ファイル保存", "設定済み（Vercel）"]]);
  const read = { service: "Vercel", linked: true, vercel: "read" as const };
  assert.deepEqual(vercelLines(statuses, read), [], "名前を読んだ時は確かめ方の行を出さない");
  assert.equal(vercelLines(statuses, { service: "Vercel", linked: true, vercel: "offline" }).length, 1);
  assert.deepEqual(vercelReadLines(read), []);
});

test("手元のみ(localOnly): 名前を読めた本番の段で手元にだけある名前を分ける。Vercel にもあれば 設定済み、VERCEL_ は数えない、読んでいない時は分けない", () => {
  const always = { backend: [], feature: [], always: true };
  const storage = service("gcs", { category: "storage", label: "GCS", need: always, env: ["STORAGE_PUBLIC_BUCKET", "STORAGE_PRIVATE_BUCKET"] });
  const oidc = service("vercelOidc", { category: "storage", label: "OIDC", need: always, env: ["VERCEL_OIDC_TOKEN"] });
  const neon = service("neon", { need: always, env: ["DATABASE_URL"] });
  const url = service("appBaseUrl", { category: "storage", label: "URL", need: always, env: ["APP_BASE_URL"], envMarks: { APP_BASE_URL: { optionalIn: [], publicUrlIn: ["production"], fallback: "" } } });
  const values = { STORAGE_PUBLIC_BUCKET: "p", STORAGE_PRIVATE_BUCKET: "q", VERCEL_OIDC_TOKEN: "t", DATABASE_URL: "d", APP_BASE_URL: "u" };
  const onVercel = new Set(["STORAGE_PUBLIC_BUCKET", "DATABASE_URL"]);
  const prod: EnvPresence = { ...env(".env.production", values), isLocalUrl: (name) => name === "APP_BASE_URL", remote: (name) => onVercel.has(name) };
  assert.deepEqual(judgeFile(storage, "always", prod), { state: "done", missing: [], localOnly: ["STORAGE_PRIVATE_BUCKET"] });
  assert.deepEqual(judgeFile(neon, "always", prod), { state: "done", missing: [] }, "Vercel にもある名前は 設定済み");
  assert.deepEqual(judgeFile(oidc, "always", prod), { state: "done", missing: [] }, "VERCEL_ で始まる名前は数えない");
  assert.deepEqual(judgeFile(url, "always", prod), { state: "missing", missing: ["APP_BASE_URL"], localUrl: ["APP_BASE_URL"] }, "手元の URL で Vercel に無い名前は今のまま未設定");
  const unread = env(".env.production", values);
  assert.deepEqual(judgeFile(storage, "always", unread), { state: "done", missing: [] }, "名前を読んでいない時は分けない");
  const categories: StatusCategory[] = [...CATEGORIES, { id: "storage", label: "ファイル保存", rows: "one" }];
  const vercelOnly = service("cdn", { category: "storage", label: "CDN", need: always, env: ["CDN_KEY"] });
  const prodWithCdn: EnvPresence = { ...prod, remote: (name) => onVercel.has(name) || name === "CDN_KEY" };
  const statuses = serviceStatuses([storage, neon, vercelOnly], facts, [env(".env.development", values), prodWithCdn]);
  const rows = tableRows(statuses, categories, FILES);
  assert.deepEqual(
    rows.map((r) => [r.categoryLabel, r.cells[".env.production"]]),
    [["データベース", "設定済み"], ["ファイル保存", "手元のみ（デプロイ時に反映）"]],
    "まとめは 手元のみ > 設定済み（Vercel）",
  );
  const missingToo = serviceStatuses([storage, url], facts, [env(".env.development", values), prod]);
  assert.equal(tableRows(missingToo, categories, FILES).find((r) => r.category === "storage")?.cells[".env.production"], "未設定", "未設定 > 手元のみ");
  const lines = renderStatus(statuses, categories, { service: "Vercel", linked: true, vercel: "read" }, FILES);
  assert.ok(lines.includes("未設定の内訳・注意:"));
  assert.ok(lines.includes("  .env.production: 手元のみ STORAGE_PRIVATE_BUCKET(次の本番デプロイ pnpm live で Vercel に足される)"));
});

test("Vercel の本番の名前を読めない時は表の前に 1 行、offline・リンクなしは出さない", () => {
  assert.deepEqual(vercelReadLines({ service: "Vercel", linked: true, vercel: "unread", why: "vercel env ls production が失敗しました" }), [
    "Vercel の本番の名前を読めない(vercel env ls production が失敗しました)。手元の .env.production だけで判定",
  ]);
  assert.deepEqual(vercelReadLines({ service: "Vercel", linked: true, vercel: "offline" }), []);
  assert.deepEqual(vercelReadLines({ service: "Vercel", linked: false }), []);
});

test("利用機能: always・選んだ実装 = 全機能、need.feature = 規則の名前(閉じた物は(無効))、need が空 = 任意、合わない実装だけ = -", () => {
  assert.equal(featuresOf(service("neon", { need: { backend: [], feature: [], always: true } }), facts), "全機能");
  assert.equal(featuresOf(service("resend", { need: { backend: ["mail.resend"], feature: [], always: false } }), facts), "全機能");
  assert.equal(featuresOf(service("google", { need: { backend: [], feature: ["mypageConnections", "payment"], always: false } }), facts), "マイページ: 外部アカウント連携・決済(無効)");
  assert.equal(featuresOf(service("line"), facts), "任意");
  assert.equal(featuresOf(service("sendgrid", { need: { backend: ["mail.sendgrid"], feature: [], always: false } }), facts), "-");
});

test("need.connection: 提供元に開いた用途があれば出て(鍵が 1 つも無い = 未使用)、利用機能は開いた用途の名前。どれも閉なら対象外", () => {
  const withOpen = { ...facts, connections: { google: ["ログイン"], line: ["ログイン", "通知"] } };
  const google = service("google", { category: "login", need: { backend: [], feature: [], always: false, connection: ["google"] }, env: ["GOOGLE_ID"] });
  const line = service("line", { category: "login", need: { backend: [], feature: [], always: false, connection: ["line"] }, env: ["LINE_ID"] });
  const x = service("x", { category: "login", need: { backend: [], feature: [], always: false, connection: ["x"] }, env: ["X_ID"] });
  assert.equal(needOf(google, withOpen), "matched");
  assert.equal(needOf(x, withOpen), "unmatched");
  assert.equal(needOf(google, facts), "unmatched");
  assert.equal(featuresOf(google, withOpen), "ログイン");
  assert.equal(featuresOf(line, withOpen), "ログイン・通知");
  assert.equal(featuresOf(x, withOpen), "-");
  const [g, l, xs] = serviceStatuses([google, line, x], withOpen, [env(".env.development", { LINE_ID: "l" })]);
  assert.deepEqual([g.files[".env.development"], l.files[".env.development"].state, xs.files[".env.development"].state], [{ state: "idle", missing: [] }, "done", "unused"]);
});

test("未使用(idle): 用途だけで出る定義で、どこにも鍵が無い時だけ。一部・片方のファイル・Vercel にだけあれば足りない方は未設定。ほかの条件で出る定義・用途が閉は今のまま", () => {
  const open = { ...facts, connections: { google: ["ログイン"] } };
  const need = { backend: [] as string[], feature: [] as string[], always: false, connection: ["google"] };
  const google = service("google", { category: "login", need, env: ["ID", "SECRET"] });
  const states = (target: StatusService, files: EnvPresence[], given: Parameters<typeof serviceStatuses>[1] = open) => serviceStatuses([target], given, files)[0].files;
  const none = FILES.map((file) => env(file, {}));
  const idle = { state: "idle", missing: [] };
  assert.deepEqual(states(google, none), { ".env.development": idle, ".env.production": idle });
  assert.deepEqual(states(google, [env(FILES[0], { ID: "v" }), none[1]]), { ".env.development": { state: "missing", missing: ["SECRET"] }, ".env.production": { state: "missing", missing: ["ID", "SECRET"] } });
  const onVercel = states(google, [none[0], { ...none[1], remote: () => true }]);
  assert.deepEqual([onVercel[FILES[0]], onVercel[FILES[1]].state], [{ state: "missing", missing: ["ID", "SECRET"] }, "done"], "本番で使っていれば開発の入れ忘れを隠さない");
  assert.equal(states(service("both", { need: { ...need, feature: ["mypageConnections"] }, env: ["ID"] }), none)[FILES[0]].state, "missing");
  assert.equal(states(google, none, facts)[FILES[0]].state, "unused");

  const statuses = serviceStatuses([google], open, none);
  assert.deepEqual(tableRows(statuses, CATEGORIES, FILES)[0].cells, { ".env.development": "未使用", ".env.production": "未使用" });
  const text = (hosting: Parameters<typeof renderStatus>[2]) => renderStatus(statuses, CATEGORIES, hosting, FILES).join("\n");
  assert.match(text({ ...linked, vercel: "read" }), /使うなら設定できる\(今は未使用。未設定に数えない\):\n- GOOGLE\(ログイン\) {2}docs\/setup\/services\/google\.md/);
  assert.doesNotMatch(text(linked), /未設定の内訳|未設定 ID/);
  assert.match(text({ ...linked, vercel: "unread" }), /Vercel の本番は見ていない/);
  assert.deepEqual(vercelLines(statuses, linked), [], "足りない名前に数えない");
});

test("need.messagingChannel: 送信チャンネルが入っていれば出る。業者まで書いた物は業者が同じ時だけ(切・替えたリポでは対象外)", () => {
  const twilio = service("twilio", { need: { backend: ["phoneVerification.twilio"], feature: [], always: false, messagingChannel: ["sms.twilio"] }, env: ["TWILIO_SENDER"] });
  const push = service("push", { need: { backend: [], feature: [], always: false, messagingChannel: ["push"] } });
  const open = (provider: string | null) => ({ ...facts, messagingChannels: { sms: { provider, label: "SMS" }, push: { provider: null, label: "プッシュ" } } });
  assert.equal(needOf(twilio, facts), "unmatched", "切");
  assert.equal(featuresOf(twilio, facts), "-");
  assert.equal(needOf(twilio, open("twilio")), "matched", "電話の確認が firebase でも出る");
  assert.equal(featuresOf(twilio, open("twilio")), "SMS");
  assert.equal(needOf(twilio, open("acme")), "unmatched", "業者を替えた");
  assert.equal(needOf(push, open("acme")), "matched", "業者を書かなければ鍵だけを見る");
  assert.equal(needOf(push, facts), "unmatched", "任意の定義とは読まない");
  const selected = { ...facts, selection: { phoneVerification: "twilio" } };
  assert.equal(needOf(twilio, selected), "matched");
  assert.equal(featuresOf(twilio, selected), "全機能");
  const [row] = serviceStatuses([twilio], open("twilio"), [env(".env.development", {})]);
  assert.deepEqual(row.files[".env.development"], { state: "missing", missing: ["TWILIO_SENDER"] });
});

test("箱の表: 区分の順、rows one は使われている定義を 1 行に(自動生成は件数)、rows each は定義ごと。状態の言葉とホスティングの行", () => {
  const always = { backend: [], feature: [], always: true };
  const services = [
    service("jwt", { category: "secret", label: "JWT 署名鍵", need: always, env: ["AUTH_JWT_SECRET"] }),
    service("cron", { category: "secret", label: "定期処理キー", need: always, env: ["CRON_SECRET"] }),
    service("resend", { category: "mail", label: "Resend", need: { backend: ["mail.resend"], feature: [], always: false }, env: ["RESEND_API_KEY"] }),
    service("sendgrid", { category: "mail", label: "SendGrid", need: { backend: ["mail.sendgrid"], feature: [], always: false }, env: ["SENDGRID_API_KEY"] }),
    service("google", { category: "login", label: "Google", env: ["GOOGLE_ID"] }),
    service("line", { category: "login", label: "LINE", env: ["LINE_ID"] }),
    service("neon", { category: "database", label: "Neon", need: always, env: ["DATABASE_URL"] }),
  ];
  const files = [env(".env.development", { AUTH_JWT_SECRET: "a", CRON_SECRET: "b", RESEND_API_KEY: "r", DATABASE_URL: "d", LINE_ID: "l" }), env(".env.production", { AUTH_JWT_SECRET: "a" })];
  const statuses = serviceStatuses(services, facts, files);
  const rows = tableRows(statuses, CATEGORIES, FILES);
  assert.deepEqual(
    rows.map((r) => [r.categoryLabel, r.service, r.features, r.cells[".env.development"], r.cells[".env.production"]]),
    [
      ["データベース", "Neon", "全機能", "設定済み", "未設定"],
      ["メール配信", "Resend", "全機能", "設定済み", "未設定"],
      ["ログイン", "Google", "任意", "対象外", "対象外"],
      ["ログイン", "LINE", "任意", "設定済み", "対象外"],
      ["秘密鍵", "自動生成(2 件)", "全機能", "設定済み", "未設定"],
    ],
  );
  const lines = renderStatus(statuses, CATEGORIES, { service: "Vercel", linked: false }, FILES);
  const grid = lines[0].split("\n");
  assert.match(grid[1], /│ 区分 +│ 採用サービス +│ 利用機能 +│ 開発環境 +│ 本番環境 +│/);
  assert.match(grid[grid.length - 2], /│ ホスティング +│ Vercel +│ 全機能 +│ - +│ 未連携 +│/);
  assert.equal(new Set(grid.map(displayWidth)).size, 1);
  const text = lines.join("\n");
  assert.match(text, /^秘密鍵の自動生成\(2 件\): 定期処理キー・JWT 署名鍵\(/m);
  assert.match(text, /^未設定の内訳・注意:$/m);
  assert.match(text, /^- 秘密鍵 定期処理キー\(cron: cron のセットアップ定義\)/m);
  assert.match(renderStatus(statuses, CATEGORIES, linked, FILES)[0], /│ ホスティング +│ Vercel +│ 全機能 +│ - +│ 連携済み +│/);
});

test("rows one で使われている定義が無い区分は採用サービス -・対象外(口が選択表に無ければ未設定)", () => {
  const mail = [service("resend", { category: "mail", label: "Resend", need: { backend: ["mail.resend"], feature: [], always: false }, env: ["RESEND_API_KEY"] })];
  const other = { selection: { mail: "fax" }, features: {} };
  assert.deepEqual(tableRows(serviceStatuses(mail, other, [env(".env.development", {})]), CATEGORIES, [".env.development"]).map((r) => [r.service, r.cells[".env.development"]]), [["-", "対象外"]]);
  const unselected = { selection: {}, features: {}, ports: ["mail"] };
  assert.deepEqual(tableRows(serviceStatuses(mail, unselected, [env(".env.development", {})]), CATEGORIES, [".env.development"]).map((r) => [r.service, r.cells[".env.development"]]), [["Resend", "未設定"]]);
});
