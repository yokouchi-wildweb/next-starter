// scripts/structure/extensions/setupCards.test.mjs
// 準備の札の検査(./setupCards.mjs、D20)の回帰テスト。札と実装は字面の文字列で渡す(作り物、実物のリポは読まない)
// - 結び: 実装の env.required を need.backend の札か need.always の札が持てば通る。欠けは上流の実装なら失敗、fork の実装なら警告だけ
// - 札の形: after の無い札・guide の住所の違い・need.backend の在らない実装・字面でない札
// - 上流の見分け: src/lib/CATALOG.md の最初の節の lib と src/domains/core/ が上流
// 実行: pnpm test scripts/structure/extensions/setupCards.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkSetupCards, upstreamJudge } from "./setupCards.mjs";

/** 札の項目(ファイル名 = 札の名前) */
const card = (owner, name, body) => ({ name, path: `${owner}/plugs/setupCards/${name}.ts`, text: `import type { SetupCard } from "@/lib/setup/points";\n\nexport const card: SetupCard = ${body};\n` });
const body = ({ need = "{}", env = "{}", after, guide }) =>
  `{ title: "t", need: ${need}, ${after ? `after: ${after}, ` : ""}env: ${env}, humanOnly: [], guide: ${JSON.stringify(guide)} }`;

const mailCard = card("src/lib/mail", "resend", body({ need: `{ backend: ["mail.resend"] }`, env: `{ RESEND_API_KEY: { how: "console", secret: true } }`, guide: "docs/setup/services/resend.md" }));
const keyCard = card("src/lib/firebase", "gcpKey", body({ need: "{ always: true }", env: `{ SA_KEY: { how: "console", secret: true } }`, guide: "docs/setup/services/gcpKey.md#鍵" }));
const resend = { key: "mail.resend", path: "src/lib/mail/plugs/mail/resend.ts", envRequired: ["RESEND_API_KEY"] };
const upstream = (path) => path.startsWith("src/lib/mail/") || path.startsWith("src/lib/firebase/") || path.startsWith("src/lib/authBackend/");

test("need.backend の札と need.always の札が env.required を持てば通る", () => {
  const auth = { key: "auth.firebase", path: "src/lib/authBackend/plugs/auth/firebase.ts", envRequired: ["SA_KEY"] };
  const local = { key: "auth.local", path: "src/lib/authBackend/plugs/auth/local.ts", envRequired: [] };
  assert.deepEqual(checkSetupCards({ implementations: [resend, auth, local], cards: [mailCard, keyCard], isUpstream: upstream }), { problems: [], warnings: [] });
});

test("上流の実装の env.required を持つ札が無ければ失敗", () => {
  const { problems, warnings } = checkSetupCards({ implementations: [resend], cards: [keyCard], isUpstream: upstream });
  assert.equal(warnings.length, 0);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /src\/lib\/mail\/plugs\/mail\/resend\.ts: env\.required の RESEND_API_KEY を持つ札が無い/);
});

test("札の env に名前が足りなければ足りない名前だけを名指す", () => {
  const impl = { ...resend, envRequired: ["RESEND_API_KEY", "RESEND_REGION"] };
  const { problems } = checkSetupCards({ implementations: [impl], cards: [mailCard], isUpstream: upstream });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /env\.required の RESEND_REGION を持つ札が無い/);
});

test("fork の実装に札が無ければ警告だけ(失敗にしない)", () => {
  const fax = { key: "mail.fax", path: "src/lib/acmeFax/plugs/mail/fax.ts", envRequired: ["FAX_TOKEN"] };
  const { problems, warnings } = checkSetupCards({ implementations: [resend, fax], cards: [mailCard], isUpstream: upstream });
  assert.deepEqual(problems, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /src\/lib\/acmeFax\/plugs\/mail\/fax\.ts: env\.required の FAX_TOKEN を持つ札が無い/);
});

test("after が無い札を指せば失敗", () => {
  const bad = card("src/lib/google", "google", body({ after: `["appBaseUrl"]`, guide: "docs/setup/services/google.md" }));
  const { problems } = checkSetupCards({ implementations: [], cards: [bad], isUpstream: upstream });
  assert.deepEqual(problems.length, 1);
  assert.match(problems[0], /after の appBaseUrl は無い札/);
});

test("guide が docs/setup/services/<札の名前>.md でなければ失敗", () => {
  const wrongName = card("src/lib/google", "google", body({ guide: "docs/setup/services/gmail.md" }));
  const wrongDir = card("src/lib/line", "line", body({ guide: "docs/setup/line.md" }));
  const notString = card("src/lib/x", "x", "{ title: \"t\", need: {}, env: {}, humanOnly: [], guide: 1 }");
  const { problems } = checkSetupCards({ implementations: [], cards: [wrongName, wrongDir, notString], isUpstream: upstream });
  assert.equal(problems.length, 3);
  for (const p of problems) assert.match(p, /guide は docs\/setup\/services\/(google|line|x)\.md/);
});

test("need.backend が在る実装を指さなければ失敗", () => {
  const bad = card("src/lib/firebase", "firebase", body({ need: `{ backend: ["authClient.firebase"] }`, guide: "docs/setup/services/firebase.md" }));
  const { problems } = checkSetupCards({ implementations: [resend], cards: [mailCard, bad], isUpstream: upstream });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /need\.backend の authClient\.firebase は在る実装でない/);
});

test("字面でない札は失敗", () => {
  const bad = { name: "neon", path: "src/lib/drizzle/plugs/setupCards/neon.ts", text: "const base = {};\nexport const card = { ...base };\n" };
  const { problems } = checkSetupCards({ implementations: [], cards: [bad], isUpstream: upstream });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /neon\.ts: card:/);
});

test("上流の見分け: CATALOG の最初の節の lib と src/domains/core/ が上流、後の節の lib は上流でない", () => {
  const root = mkdtempSync(join(tmpdir(), "setup-cards-"));
  try {
    mkdirSync(join(root, "src/lib"), { recursive: true });
    writeFileSync(join(root, "src/lib/CATALOG.md"), "# 目録\n\n## next-starter\n- src/lib/mail — メール\n\n## acme\n- src/lib/acmeFax — FAX\n");
    const isUpstream = upstreamJudge(root);
    assert.equal(isUpstream("src/lib/mail/plugs/mail/resend.ts"), true);
    assert.equal(isUpstream("src/domains/core/messaging/plugs/setupCards/unsubscribe.ts"), true);
    assert.equal(isUpstream("src/lib/acmeFax/plugs/mail/fax.ts"), false);
    assert.equal(isUpstream("src/lib/mailer/plugs/mail/x.ts"), false, "名前の前方一致で取り違えない");
    assert.equal(isUpstream("src/domains/acme/plugs/setupCards/fax.ts"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
