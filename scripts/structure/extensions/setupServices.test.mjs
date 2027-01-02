// scripts/structure/extensions/setupServices.test.mjs
// セットアップ定義の検査(./setupServices.mjs、D20)の回帰テスト。セットアップ定義と実装は字面の文字列で渡す(作り物、実物のリポは読まない)
// - 結び: 実装の env.required を need.backend のセットアップ定義か need.always のセットアップ定義が持てば通る。欠けは上流の実装なら失敗、fork の実装なら警告だけ
// - セットアップ定義の形: after の無いセットアップ定義・guide の住所の違い・need.backend の在らない実装・字面でないセットアップ定義・env の項目の印(optionalIn・publicUrlIn・fallback)
// - 区分: category が無い・語彙に無いは失敗(fork の定義も)。label が無い・空も失敗
// - need.connection: 外部の提供元(点 connectionProviders)の名前でなければ失敗
// - need.messagingChannel: 送信チャンネル(点 messagingChannels)の名前でなければ失敗(業者は照らさない)
// - 上流の見分け: src/lib/CATALOG.md の最初の節の lib と src/domains/core/ が上流
// 実行: pnpm test scripts/structure/extensions/setupServices.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkSetupServices, readSetupService, upstreamJudge } from "./setupServices.mjs";

/** セットアップ定義の項目(ファイル名 = セットアップ定義の名前) */
const service = (owner, name, body) => ({ name, path: `${owner}/plugs/setupServices/${name}.ts`, text: `import type { SetupService } from "@/lib/setup/points";\n\nexport const service: SetupService = ${body};\n` });
const body = ({ need = "{}", env = "{}", after, guide, category = `"database"`, label = `"L"` }) =>
  `{ title: "t", ${label === null ? "" : `label: ${label}, `}${category === null ? "" : `category: ${category}, `}need: ${need}, ${after ? `after: ${after}, ` : ""}env: ${env}, humanOnly: [], guide: ${JSON.stringify(guide)} }`;

const mailService = service("src/lib/mail", "resend", body({ need: `{ backend: ["mail.resend"] }`, env: `{ RESEND_API_KEY: { how: "console", secret: true } }`, guide: "docs/setup/services/resend.md" }));
const keyService = service("src/lib/firebase", "gcpKey", body({ need: "{ always: true }", env: `{ SA_KEY: { how: "console", secret: true } }`, guide: "docs/setup/services/gcpKey.md#鍵" }));
const resend = { key: "mail.resend", path: "src/lib/mail/plugs/mail/resend.ts", envRequired: ["RESEND_API_KEY"] };
const upstream = (path) => path.startsWith("src/lib/mail/") || path.startsWith("src/lib/firebase/") || path.startsWith("src/lib/phoneVerificationBackend/");

test("need.backend のセットアップ定義と need.always のセットアップ定義が env.required を持てば通る", () => {
  const phone = { key: "phoneVerification.firebase", path: "src/lib/phoneVerificationBackend/plugs/phoneVerification/firebase.ts", envRequired: ["SA_KEY"] };
  const bare = { key: "phoneVerification.bare", path: "src/lib/phoneVerificationBackend/plugs/phoneVerification/bare.ts", envRequired: [] };
  assert.deepEqual(checkSetupServices({ implementations: [resend, phone, bare], services: [mailService, keyService], isUpstream: upstream }), { problems: [], warnings: [] });
});

test("上流の実装の env.required を持つセットアップ定義が無ければ失敗", () => {
  const { problems, warnings } = checkSetupServices({ implementations: [resend], services: [keyService], isUpstream: upstream });
  assert.equal(warnings.length, 0);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /src\/lib\/mail\/plugs\/mail\/resend\.ts: env\.required の RESEND_API_KEY を持つセットアップ定義が無い/);
});

test("セットアップ定義の env に名前が足りなければ足りない名前だけを名指す", () => {
  const impl = { ...resend, envRequired: ["RESEND_API_KEY", "RESEND_REGION"] };
  const { problems } = checkSetupServices({ implementations: [impl], services: [mailService], isUpstream: upstream });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /env\.required の RESEND_REGION を持つセットアップ定義が無い/);
});

test("fork の実装にセットアップ定義が無ければ警告だけ(失敗にしない)", () => {
  const fax = { key: "mail.fax", path: "src/lib/acmeFax/plugs/mail/fax.ts", envRequired: ["FAX_TOKEN"] };
  const { problems, warnings } = checkSetupServices({ implementations: [resend, fax], services: [mailService], isUpstream: upstream });
  assert.deepEqual(problems, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /src\/lib\/acmeFax\/plugs\/mail\/fax\.ts: env\.required の FAX_TOKEN を持つセットアップ定義が無い/);
});

test("after が無いセットアップ定義を指せば失敗", () => {
  const bad = service("src/lib/google", "google", body({ after: `["appBaseUrl"]`, guide: "docs/setup/services/google.md" }));
  const { problems } = checkSetupServices({ implementations: [], services: [bad], isUpstream: upstream });
  assert.deepEqual(problems.length, 1);
  assert.match(problems[0], /after の appBaseUrl は無いセットアップ定義/);
});

test("guide が docs/setup/services/<セットアップ定義の名前>.md でなければ失敗", () => {
  const wrongName = service("src/lib/google", "google", body({ guide: "docs/setup/services/gmail.md" }));
  const wrongDir = service("src/lib/line", "line", body({ guide: "docs/setup/line.md" }));
  const notString = service("src/lib/x", "x", "{ title: \"t\", label: \"X\", category: \"login\", need: {}, env: {}, humanOnly: [], guide: 1 }");
  const { problems } = checkSetupServices({ implementations: [], services: [wrongName, wrongDir, notString], isUpstream: upstream });
  assert.equal(problems.length, 3);
  for (const p of problems) assert.match(p, /guide は docs\/setup\/services\/(google|line|x)\.md/);
});

test("need.backend が在る実装を指さなければ失敗", () => {
  const bad = service("src/lib/firebase", "firebase", body({ need: `{ backend: ["phoneVerificationClient.firebase"] }`, guide: "docs/setup/services/firebase.md" }));
  const { problems } = checkSetupServices({ implementations: [resend], services: [mailService, bad], isUpstream: upstream });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /need\.backend の phoneVerificationClient\.firebase は在る実装でない/);
});

test("need.connection は在る外部の提供元の名前(providers を渡した時だけ照らす)。readSetupService は connection を読む", () => {
  const google = service("src/lib/google", "google", body({ need: `{ connection: ["google"] }`, guide: "docs/setup/services/google.md" }));
  const typo = service("src/lib/x", "x", body({ need: `{ connection: ["twitter"] }`, guide: "docs/setup/services/x.md" }));
  const read = readSetupService(google);
  assert.ok(!("problem" in read));
  assert.deepEqual(read.service.need, { backend: [], feature: [], always: false, connection: ["google"], messagingChannel: [] });
  const { problems } = checkSetupServices({ implementations: [], services: [google, typo], isUpstream: upstream, providers: ["google", "line", "x"] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /need\.connection の twitter は在る外部の提供元でない.*google, line, x/);
  assert.deepEqual(checkSetupServices({ implementations: [], services: [typo], isUpstream: upstream }).problems, []);
});

test("need.messagingChannel の鍵は在る送信チャンネルの名前(channels を渡した時だけ照らす)。業者は照らさない", () => {
  const sms = service("src/lib/acmeSms", "acmeSms", body({ need: `{ messagingChannel: ["sms.acme", "push"] }`, guide: "docs/setup/services/acmeSms.md" }));
  const typo = service("src/lib/acmeTypo", "acmeTypo", body({ need: `{ messagingChannel: ["smss.acme"] }`, guide: "docs/setup/services/acmeTypo.md" }));
  const read = readSetupService(sms);
  assert.ok("service" in read);
  assert.deepEqual(read.service.need.messagingChannel, ["sms.acme", "push"]);
  const { problems } = checkSetupServices({ implementations: [], services: [sms, typo], isUpstream: upstream, channels: ["email", "push", "sms"] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /acmeTypo\.ts: need\.messagingChannel の smss\.acme は在る送信チャンネルでない.*email, push, sms/);
  assert.deepEqual(checkSetupServices({ implementations: [], services: [typo], isUpstream: upstream }).problems, []);
});

test("字面でないセットアップ定義は失敗", () => {
  const bad = { name: "neon", path: "src/lib/drizzle/plugs/setupServices/neon.ts", text: "const base = {};\nexport const service = { ...base };\n" };
  const { problems } = checkSetupServices({ implementations: [], services: [bad], isUpstream: upstream });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /neon\.ts: service:/);
});

test("env の項目の印: 段の配列と fallback を読み、印の無い名前は envMarks に出さない", () => {
  const url = service("src/lib/url", "appBaseUrl", body({ need: "{ always: true }", env: `{ APP_BASE_URL: { how: "generated", secret: false, optionalIn: ["production"], publicUrlIn: ["production"], fallback: "設定の baseUrl に落ちる" }, OTHER: { how: "console", secret: false } }`, guide: "docs/setup/services/appBaseUrl.md" }));
  const read = readSetupService(url);
  assert.ok("service" in read);
  assert.deepEqual(read.service.env, ["APP_BASE_URL", "OTHER"]);
  assert.deepEqual(read.service.envMarks, { APP_BASE_URL: { optionalIn: ["production"], publicUrlIn: ["production"], fallback: "設定の baseUrl に落ちる" } });
  assert.deepEqual(checkSetupServices({ implementations: [], services: [url], isUpstream: upstream }).problems, []);
});

test("env の項目の印の形の誤り(知らない段・配列でない・optionalIn の無い fallback)は失敗", () => {
  const bad = service("src/lib/url", "appBaseUrl", body({ env: `{ A: { how: "console", secret: false, optionalIn: ["staging"] }, B: { how: "console", secret: false, publicUrlIn: "production" }, C: { how: "console", secret: false, fallback: "x" } }`, guide: "docs/setup/services/appBaseUrl.md" }));
  const { problems } = checkSetupServices({ implementations: [], services: [bad], isUpstream: upstream });
  assert.equal(problems.length, 3);
  assert.match(problems[0], /env\.A: optionalIn は段の配列/);
  assert.match(problems[1], /env\.B: publicUrlIn は段の配列/);
  assert.match(problems[2], /env\.C: fallback は optionalIn がある時だけ/);
});

test("上流の見分け: CATALOG の最初の節の lib と src/domains/core/ が上流、後の節の lib は上流でない", () => {
  const root = mkdtempSync(join(tmpdir(), "setup-services-"));
  try {
    mkdirSync(join(root, "src/lib"), { recursive: true });
    writeFileSync(join(root, "src/lib/CATALOG.md"), "# 目録\n\n## next-starter\n- src/lib/mail — メール\n\n## acme\n- src/lib/acmeFax — FAX\n");
    const isUpstream = upstreamJudge(root);
    assert.equal(isUpstream("src/lib/mail/plugs/mail/resend.ts"), true);
    assert.equal(isUpstream("src/domains/core/messaging/plugs/setupServices/unsubscribe.ts"), true);
    assert.equal(isUpstream("src/lib/acmeFax/plugs/mail/fax.ts"), false);
    assert.equal(isUpstream("src/lib/mailer/plugs/mail/x.ts"), false, "名前の前方一致で取り違えない");
    assert.equal(isUpstream("src/domains/acme/plugs/setupServices/fax.ts"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("category が無い・区分の語彙に無いセットアップ定義は失敗(fork の定義も)、語彙の区分は通る", () => {
  const none = service("src/lib/acme", "acme", body({ guide: "docs/setup/services/acme.md", category: null }));
  const unknown = service("src/lib/acmePay", "acmePay", body({ guide: "docs/setup/services/acmePay.md", category: `"payment"` }));
  const login = service("src/lib/acmeLogin", "acmeLogin", body({ guide: "docs/setup/services/acmeLogin.md", category: `"login"` }));
  const { problems, warnings } = checkSetupServices({ implementations: [], services: [none, unknown, login], isUpstream: () => false });
  assert.deepEqual(warnings, []);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /src\/lib\/acme\/plugs\/setupServices\/acme\.ts: category が無い/);
  assert.match(problems[1], /acmePay\.ts: category の payment は区分の語彙に無い/);
  assert.equal(readSetupService(login).service.category, "login");
});

test("label が無い・空のセットアップ定義は失敗、在れば読む", () => {
  const none = service("src/lib/acme", "acme", body({ guide: "docs/setup/services/acme.md", label: null }));
  const blank = service("src/lib/acmeMail", "acmeMail", body({ guide: "docs/setup/services/acmeMail.md", label: `"  "` }));
  const named = service("src/lib/acmeDb", "acmeDb", body({ guide: "docs/setup/services/acmeDb.md", label: `"Acme DB"` }));
  const { problems } = checkSetupServices({ implementations: [], services: [none, blank, named], isUpstream: () => false });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /acme\.ts: label が無い/);
  assert.match(problems[1], /acmeMail\.ts: label が無い/);
  assert.equal(readSetupService(named).service.label, "Acme DB");
});
