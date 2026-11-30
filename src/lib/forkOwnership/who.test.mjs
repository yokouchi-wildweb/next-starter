// pnpm workflow ownership who(who.mjs / whoCli.mjs)の検査。一時の git リポジトリ(Tier1・中間 Tier・fork)を os.tmpdir に作る(ネットワーク不要)
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { explainPath, explainView } from "./explain.mjs";
import { readForkIdentity } from "./forkIds.mjs";
import { parseIntake } from "./intake.mjs";
import { fingerprint } from "./permits.mjs";
import { overrideCandidate, replaceCandidate, whoOwns } from "./who.mjs";

/**
 * @import { ExplainAnswer, ExplainTier } from "./explain.mjs"
 * @import { WhoAnswer } from "./who.mjs"
 */

// 走らせるのは pnpm workflow ownership who の入口(whoCli.mjs は読み込んだだけでは走らない。runOwnershipWhoCli を呼ぶ)
const CLI = resolve(import.meta.dirname, "../../../scripts/workflow/ownership/who.mjs");
const REPO_ROOT = resolve(import.meta.dirname, "../../..");
/** このリポの本物のファイル(宣言・出力の種類のデータ)を表の木に写す */
const real = (/** @type {string} */ path) => readFileSync(join(REPO_ROOT, path), "utf8");
const TIER1_ID = "parent";

/** @type {Record<string, string | undefined>} */
const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};
delete ENV.FORK_OWNERSHIP_PARENT;

const git = (/** @type {string} */ cwd, /** @type {string[]} */ ...args) => execFileSync("git", args, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const write = (/** @type {string} */ root, /** @type {string} */ path, /** @type {string} */ text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const commitAll = (/** @type {string} */ root, /** @type {string} */ message) => {
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", message);
};
const cli = (/** @type {string} */ cwd, /** @type {string[]} */ ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, env: ENV, encoding: "utf8" });
/**
 * 答えのうち 1 パスの物(未検証・パスが無ければ失敗)
 * @param {WhoAnswer} answer
 * @param {string} path
 */
const resultOf = (answer, path) => {
  if (answer.status === "unverified") assert.fail(`未検証: ${answer.reason}`);
  const result = answer.results.find((item) => item.path === path);
  assert.ok(result, path);
  return result;
};
const actions = (/** @type {{ allowed: { action: string }[] }} */ result) => result.allowed.map((item) => item.action);

const INTAKE = [
  "edit src/config/**  # 値",
  "append src/lib/CATALOG.md  # 目録",
  "edit .claude/rules/project.md  # 概要",
  "edit repo.json  # 名前と段",
  "add src/app/**/_screen/**/*.replace.{ts,tsx}  # Screen の丸ごと置き換え",
  "edit src/domains/**/entities/*/entity.override.ts  # 登録の apiAccess の上書き",
  "generated src/registry/district-map.jsonl  # pnpm generate district-map",
  "debt src/domains/core/user/debt.ts  # 案内 → 20260101-000000-debt-intake",
  "",
].join("\n");

/** @type {string} 一時の置き場(before で作る) */
let tmp;
let counter = 0;

function makeTier1() {
  const root = join(tmp, `tier1-${(counter += 1)}`);
  mkdirSync(root);
  git(root, "init", "-q", "-b", "main");
  write(root, "src/lib/CATALOG.md", `# 目録\n\n## ${TIER1_ID}\n- src/lib/crud — CRUD\n`);
  write(root, "repo.json", `{\n  "repo_id": "${TIER1_ID}",\n  "tier": "root"\n}\n`);
  write(root, "src/lib/crud/index.ts", "export const crud = 1;\n");
  write(root, "src/config/app.config.ts", "export const app = { name: 'base' };\n");
  write(root, "src/config/ui.config.ts", "export const ui = 1;\n");
  write(root, "src/domains/core/user/user.ts", "export const user = 1;\n");
  write(root, "src/domains/core/user/debt.ts", "export const debt = 1;\n");
  write(root, "src/domains/core/user/entities/user/entity.json", "{}\n");
  write(root, "src/registry/district-map.jsonl", "{}\n");
  write(root, "src/app/admin/_screen/HomeScreen.tsx", "export const HomeScreen = 1;\n");
  write(root, ".notices/README.md", "# notices\n");
  write(root, "src/lib/forkOwnership/intake.txt", INTAKE);
  commitAll(root, "base");
  return root;
}

/**
 * parent を clone した fork(親の remote = upstream)。台帳の upstream: = 今の親の版
 * @param {string} parent
 * @param {string} forkId
 */
function makeFork(parent, forkId) {
  const root = join(tmp, `${forkId}-${(counter += 1)}`);
  git(tmp, "clone", "-q", parent, root);
  git(root, "remote", "rename", "origin", "upstream");
  write(root, "repo.json", `{\n  "repo_id": "${forkId}",\n  "tier": "middle"\n}\n`);
  write(root, `.notices/applied/${forkId}.md`, `# APPLIED LEDGER\n- id:fork-init | date:x | commit:- | upstream:${git(root, "rev-parse", "upstream/main").trim()} | notes:-\n`);
  commitAll(root, "fork start");
  return root;
}

describe("pnpm workflow ownership who", () => {
  before(() => {
    tmp = mkdtempSync(join(tmpdir(), "fork-ownership-who-"));
  });
  after(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  test("候補の名前: <名前>.replace(.default の隣も)と <対象>.override.ts、cron のフォルダは task.override.ts", () => {
    assert.equal(replaceCandidate("src/app/a/_screen/X.tsx"), "src/app/a/_screen/X.replace.tsx");
    assert.equal(replaceCandidate("src/a/b.default.ts"), "src/a/b.replace.ts");
    assert.equal(replaceCandidate("src/a/b.replace.ts"), null);
    assert.equal(replaceCandidate("src/a/b.json"), null);
    assert.equal(overrideCandidate("src/f/entities/a/entity.json"), "src/f/entities/a/entity.override.ts");
    assert.equal(overrideCandidate("src/f/roles/a.role.json"), "src/f/roles/a.role.override.ts");
    assert.equal(overrideCandidate("src/app/api/cron/x/task.ts"), "src/app/api/cron/x/task.override.ts");
    assert.equal(overrideCandidate("src/app/api/cron/x/route.ts"), "src/app/api/cron/x/task.override.ts");
    assert.equal(overrideCandidate("src/app/api/cron/x/task.override.ts"), null);
  });

  test("Tier1: 直接の fork から見た答え(基準 = HEAD)。受け口・置き換え・上書き・生成物・負債・足す場所", () => {
    const root = makeTier1();
    const answer = whoOwns(root, [
      "src/config/app.config.ts",
      "src/domains/core/user/user.ts",
      "src/domains/core/user/debt.ts",
      "src/app/admin/_screen/HomeScreen.tsx",
      "src/domains/core/user/entities/user/entity.json",
      "src/registry/district-map.jsonl",
      "src/domains/game/game.ts",
      "src/lib/crud/extra.ts",
    ]);
    assert.equal(answer.status, "tier1");
    const config = resultOf(answer, "src/config/app.config.ts");
    assert.equal(config.owner.kind, "tier1");
    assert.deepEqual(actions(config), ["edit"]);
    assert.equal(config.evidence.intake?.glob, "src/config/**");

    const core = resultOf(answer, "src/domains/core/user/user.ts");
    assert.deepEqual(actions(core), ["none"]);
    assert.deepEqual(core.blocked, [{ action: "edit", reason: "outside-intake" }]);
    assert.deepEqual(resultOf(answer, "src/domains/core/user/debt.ts").blocked, [{ action: "edit", reason: "debt" }]);

    const screen = resultOf(answer, "src/app/admin/_screen/HomeScreen.tsx");
    assert.deepEqual(actions(screen), ["replace"]);
    assert.equal(screen.allowed[0].path, "src/app/admin/_screen/HomeScreen.replace.tsx");
    assert.deepEqual(actions(resultOf(answer, "src/domains/core/user/entities/user/entity.json")), ["override"]);

    const map = resultOf(answer, "src/registry/district-map.jsonl");
    assert.equal(map.owner.kind, "generated");
    assert.equal(map.owner.tier, "tier1");

    const missing = resultOf(answer, "src/domains/game/game.ts");
    assert.equal(missing.owner.kind, "missing");
    assert.deepEqual(actions(missing), ["add"]);
    assert.deepEqual(resultOf(answer, "src/lib/crud/extra.ts").blocked, [{ action: "add", reason: "inside-unit-add" }]);

    const run = cli(root, "src/config/app.config.ts");
    assert.equal(run.status, 0);
    assert.match(run.stdout, /Tier1\(parent\)/);
  });

  test("答えの欄(D312): kind = 受け口の一覧の行の種類、read = 読んだ版。--base はその版の木と受け口の一覧で答える(D313)", () => {
    const root = makeTier1();
    const first = git(root, "rev-parse", "HEAD").trim();
    // 次の版で受け口の一覧に生成物の行を足す: --base=<最初の版> では行が無い
    write(root, "src/registry/extra.ts", "export const extra = 1;\n");
    write(root, "src/lib/forkOwnership/intake.txt", `${INTAKE}generated src/registry/extra.ts  # 生成器 extra の出力\n`);
    commitAll(root, "extra");
    const head = git(root, "rev-parse", "HEAD").trim();

    const now = whoOwns(root, ["src/registry/extra.ts", "src/config/app.config.ts"]);
    assert.equal(now.status, "tier1");
    assert.deepEqual(now.read, { base: head, head });
    assert.equal(resultOf(now, "src/registry/extra.ts").kind, "generated");
    assert.equal(resultOf(now, "src/config/app.config.ts").kind, "edit");

    const before = whoOwns(root, ["src/registry/extra.ts"], { base: first });
    assert.equal(before.status, "tier1");
    assert.deepEqual(before.read, { base: first, head });
    assert.equal(resultOf(before, "src/registry/extra.ts").kind, null, "最初の版の受け口の一覧には行が無い");
    assert.equal(resultOf(before, "src/registry/extra.ts").owner.kind, "missing");

    assert.equal(whoOwns(root, ["src/a.ts"], { base: "nope" }).status, "unverified");
    const run = cli(root, `--base=${first}`, "src/registry/extra.ts");
    assert.equal(run.status, 0);
    assert.match(run.stdout, /読んだ版: 基準 [0-9a-f]{10}/);
    assert.equal(cli(root, "--base=nope", "src/a.ts").status, 2);
  });

  test("fork: 今の差分(受け口の中・違反と許可の下書き)、fork の物、フォルダは中のファイルに広げる", () => {
    const fork = makeFork(makeTier1(), "child");
    write(fork, "src/config/app.config.ts", "export const app = { name: 'child' };\n");
    write(fork, "src/domains/core/user/user.ts", "export const user = 2;\n");
    write(fork, "src/domains/game/game.ts", "export const game = 1;\n");
    commitAll(fork, "fork edits");
    const answer = whoOwns(fork, ["src/config", "src/domains/core/user/user.ts", "src/domains/game/game.ts"], { fetch: false });
    assert.equal(answer.status, "ok");
    assert.equal(answer.ownerId, "child");
    assert.equal(answer.base, git(fork, "rev-parse", "upstream/main").trim());

    assert.deepEqual(
      answer.results.map((item) => item.path).filter((path) => path.startsWith("src/config/")),
      ["src/config/app.config.ts", "src/config/ui.config.ts"],
    );
    const config = resultOf(answer, "src/config/app.config.ts");
    assert.deepEqual(config.evidence.current, { status: "M", reason: "intake", verdict: "ok" });
    assert.equal(resultOf(answer, "src/config/ui.config.ts").evidence.current, null);

    const core = resultOf(answer, "src/domains/core/user/user.ts");
    assert.equal(core.owner.kind, "tier1");
    assert.equal(core.evidence.current?.reason, "outside-intake");
    assert.match(core.evidence.current?.permitDraft ?? "", /^src\/domains\/core\/user\/user\.ts upreq:/);

    const own = resultOf(answer, "src/domains/game/game.ts");
    assert.equal(own.owner.kind, "fork");
    assert.deepEqual(actions(own), ["edit"]);
    assert.equal(own.evidence.current?.reason, "added");
    // 型: fork の物 = own(置くファイル = そのパス)、変える口の無い親の物 = none(/order <直接の親>)
    assert.deepEqual([own.type, own.write], ["own", "src/domains/game/game.ts"]);
    assert.deepEqual([core.type, core.order], ["none", "/order parent"]);
    const text = cli(fork, "--no-fetch", "src/domains/core/user/user.ts");
    assert.equal(text.status, 0);
    assert.match(text.stdout, /型: 変えられない/);
    assert.match(text.stdout, /依頼: \/order parent/);
  });

  test("fork: 一時許可の行を根拠に出す(valid)", () => {
    const fork = makeFork(makeTier1(), "child");
    const path = "src/domains/core/user/user.ts";
    const base = readFileSync(join(fork, path), "utf8");
    const head = "export const user = 3;\n";
    write(fork, path, head);
    write(fork, ".fork-ownership/child.permits.txt", `${path} upreq:20260102-000000-user-intake base:${fingerprint(base, null)} head:${fingerprint(head, null)}  # 受け口待ち\n`);
    commitAll(fork, "permitted edit");
    const result = resultOf(whoOwns(fork, [path], { fetch: false }), path);
    assert.equal(result.evidence.current?.verdict, "permitted");
    assert.deepEqual(result.evidence.permit, { line: 1, upreqs: ["20260102-000000-user-intake"], state: "valid" });
  });

  test("多段: 中間 Tier が足したファイルは中間 Tier <fork_id> の物(書き換え可)", () => {
    const tier1 = makeTier1();
    const middle = makeFork(tier1, "mid");
    write(middle, "src/domains/shop/shop.ts", "export const shop = 1;\n");
    commitAll(middle, "mid adds shop");
    const child = makeFork(middle, "child");
    const answer = whoOwns(child, ["src/domains/shop/shop.ts", "src/config/app.config.ts"], { fetch: false });
    assert.equal(answer.status, "ok");
    assert.deepEqual(
      answer.tier1.chain.map((step) => step.name),
      ["mid"],
    );
    const shop = resultOf(answer, "src/domains/shop/shop.ts");
    assert.equal(shop.owner.kind, "middle");
    assert.equal(shop.owner.forkId, "mid");
    assert.deepEqual(actions(shop), ["edit"]);
    assert.equal(resultOf(answer, "src/config/app.config.ts").owner.kind, "tier1");
  });

  test("未検証(2): 親の remote が無い・台帳に無い notice がある", () => {
    const tier1 = makeTier1();
    const fork = makeFork(tier1, "child");
    write(tier1, ".notices/20260103-000000-new.md", "# DOWNSTREAM NOTICE id:20260103-000000-new\n");
    commitAll(tier1, "new notice");
    git(fork, "fetch", "-q", "upstream");
    git(fork, "merge", "-q", "--no-edit", "upstream/main");
    const unrecorded = whoOwns(fork, ["src/config/app.config.ts"], { fetch: false });
    assert.equal(unrecorded.status, "unverified");
    assert.deepEqual(unrecorded.unrecorded, ["20260103-000000-new"]);
    assert.equal(cli(fork, "--no-fetch", "src/config/app.config.ts").status, 2);

    git(fork, "remote", "remove", "upstream");
    assert.equal(whoOwns(fork, ["src/config/app.config.ts"], { fetch: false }).status, "unverified");
    assert.equal(cli(fork, "--bogus").status, 2);
  });
});

describe("型の答え(パスの表、explain.mjs)", () => {
  // 表の木: 宣言と出力の種類のデータはこのリポの本物を写し、その周りに代表のファイルを置く
  /** @type {Record<string, string>} */
  const tree = {
    "src/lib/forkOwnership/intake.txt": [
      "edit src/config/**  # 値",
      "self repo.json  # 名前と段(型 5)",
      "generated src/registry/district-map.jsonl  # 生成器の出力",
      "region src/registry/**/*.ts  # 生成器の区画",
      "generated src/domains/*/entities/drizzle.ts  # 生成器 registry の出力(集める入口)",
      "self vercel.json  # Vercel の設定(型 5、crons は生成器 cron の持ち分)",
      "",
    ].join("\n"),
    "scripts/structure/district-map/phase.json": JSON.stringify({ generate: "generate.mjs", outputs: ["src/registry/district-map.jsonl"] }),
    // part = ファイルの中の持ち分(D318)、regions = 区画の行の出どころ
    "scripts/structure/cron/phase.json": JSON.stringify({ generate: "generate.mjs", outputs: [{ glob: "vercel.json", kind: "every-run", source: "src/app/api/cron/*/task.ts", part: "crons" }] }),
    "scripts/structure/registry/phase.json": JSON.stringify({ generate: "generate.mjs", outputs: [{ glob: "src/domains/*/entities/drizzle.ts", kind: "every-run", source: "scripts/structure/registry/phase.json" }], regions: ["src/registry/**/*.ts"] }),
    "vercel.json": "{}\n",
    "src/registry/schemaRegistry.ts": "export const s = 1;\n",
    "scripts/structure/domain/phase.json": real("scripts/structure/domain/phase.json"),
    "src/registry/district-map.jsonl": "{}\n",
    // 1 行スイッチ
    "src/domains/core/couponIssuerGrant/services/server/programConfig.default.ts": "export const programConfig = 1;\n",
    "src/domains/core/couponIssuerGrant/services/server/programConfig.ts": 'export * from "./programConfig.default";\n',
    // 画面と枠のスイッチ
    "src/app/(user)/layout.tsx": 'export { UserLayout as default } from "./_layout/UserLayout";\n',
    "src/app/(user)/_layout/UserLayout.tsx": "export function UserLayout() {}\n",
    // 上の Tier が既に置き換えた枠(スイッチが <Layout>.replace を指す)
    "src/app/admin/layout.tsx": 'export { AdminLayout as default } from "./_layout/AdminLayout.replace";\n',
    "src/app/admin/_layout/AdminLayout.tsx": "export function AdminLayout() {}\n",
    "src/app/admin/_layout/AdminLayout.replace.tsx": "export function AdminLayout() {}\n",
    "src/app/admin/home/page.tsx": 'export { HomeScreen as default } from "./_screen/HomeScreen";\n',
    "src/app/(user)/frame.ts": "export const frame = {};\n",
    "src/app/(user)/about/page.tsx": 'export { AboutScreen as default } from "./_screen/AboutScreen";\n',
    "src/app/(user)/about/_screen/AboutScreen.tsx": "export function AboutScreen() {}\n",
    // 受け口と上書きの対象の点(宣言は本物)
    "src/domains/core/admin/extensionPoints.ts": real("src/domains/core/admin/extensionPoints.ts"),
    "src/domains/core/user/plugs/adminMenuItems/usersGeneral.ts": "export const item = {};\n",
    "src/domains/core/user/extensionPoints.ts": real("src/domains/core/user/extensionPoints.ts"),
    "src/domains/core/user/roles/editor.role.json": "{}\n",
    "src/domains/core/user/user.ts": "export const user = 1;\n",
    "src/lib/cron/extensionPoints.ts": real("src/lib/cron/extensionPoints.ts"),
    "src/lib/cron/config.ts": "export const config = {};\n",
    "src/app/api/cron/sweep/task.ts": "export const task = {};\n",
    "src/app/api/cron/sweep/route.ts": "export const GET = 1;\n",
    "src/lib/domain/extensionPoints.ts": real("src/lib/domain/extensionPoints.ts"),
    "src/domains/core/user/entities/user/entity.json": "{}\n",
    "src/domains/core/user/services/server/userService.ts": "export const userService = 1;\n",
    "src/domains/core/userProfile/extensionPoints.ts": real("src/domains/core/userProfile/extensionPoints.ts"),
    "src/domains/core/userProfile/entities/shopProfile/entity.json": "{}\n",
    // 置き場
    "src/styles/core/extensionPoints.ts": real("src/styles/core/extensionPoints.ts"),
    "src/styles/core/palette.css": ":root {}\n",
    "src/styles/core/theme.css": "@theme {}\n",
    "src/styles/palette.css": "/* fork */\n",
    "src/lib/districtMap/extensionPoints.ts": real("src/lib/districtMap/extensionPoints.ts"),
    "src/config/app/site.config.ts": "export const site = {};\n",
    // pnpm generate domain の物(generate: true / false)
    "src/domains/sample/domain.json": JSON.stringify({ domainConfigVersion: "2.0" }),
    "src/domains/sample/entities/sample/entity.json": JSON.stringify({ plural: "samples" }),
    "src/domains/sample/entities/sample/drizzle.ts": "export const t = 1;\n",
    // 集める入口 entities/<種類>.ts は pnpm generate registry の物(generate: false のドメインにも書く)
    "src/domains/sample/entities/drizzle.ts": "export * from \"./sample/drizzle\";\n",
    "src/domains/hand/entities/drizzle.ts": "export * from \"./hand/drizzle\";\n",
    "src/domains/sample/services/server/sampleBase.ts": "export const b = 1;\n",
    "src/domains/sample/seed.ts": "export default 1;\n",
    "src/app/admin/(protected)/samples/_screen/loader.ts": "export const loader = 1;\n",
    "src/domains/hand/domain.json": JSON.stringify({ domainConfigVersion: "2.0" }),
    "src/domains/hand/entities/hand/entity.json": JSON.stringify({ generate: false }),
    "src/domains/hand/entities/hand/drizzle.ts": "export const t = 1;\n",
  };
  const view = explainView({ files: Object.keys(tree), read: (path) => tree[path] ?? null, intake: parseIntake(tree["src/lib/forkOwnership/intake.txt"]).rules });
  const explain = (/** @type {string} */ path, /** @type {ExplainTier} */ tier = "tier1", addable = false) => explainPath(path, view, { tier, addable, parent: "parent" });
  const pick = (/** @type {ExplainAnswer} */ result) => ({ type: result.type, write: result.write, keys: result.keys, ...(result.source ? { source: result.source } : {}), ...(result.order ? { order: result.order } : {}) });

  /** @type {[string, string, object][]} */
  const ROWS = [
    // 型 1
    ["1 行スイッチ(素の名前)", "src/domains/core/couponIssuerGrant/services/server/programConfig.ts", { type: "1", write: "src/domains/core/couponIssuerGrant/services/server/programConfig.replace.ts", keys: null, source: "src/domains/core/couponIssuerGrant/services/server/programConfig.ts" }],
    ["1 行スイッチ(既定)", "src/domains/core/couponIssuerGrant/services/server/programConfig.default.ts", { type: "1", write: "src/domains/core/couponIssuerGrant/services/server/programConfig.replace.ts", keys: null, source: "src/domains/core/couponIssuerGrant/services/server/programConfig.ts" }],
    ["画面の page.tsx", "src/app/(user)/about/page.tsx", { type: "1", write: "src/app/(user)/about/_components/", keys: null, source: "src/app/(user)/about/page.tsx" }],
    ["_screen の部品 → page.tsx", "src/app/(user)/about/_screen/AboutScreen.tsx", { type: "1", write: "src/app/(user)/about/_components/", keys: null, source: "src/app/(user)/about/page.tsx" }],
    ["枠の layout.tsx → 既定の隣の .replace", "src/app/(user)/layout.tsx", { type: "1", write: "src/app/(user)/_layout/UserLayout.replace.tsx", keys: null, source: "src/app/(user)/layout.tsx" }],
    ["_layout の部品 → layout.tsx の向け先の .replace", "src/app/(user)/_layout/UserLayout.tsx", { type: "1", write: "src/app/(user)/_layout/UserLayout.replace.tsx", keys: null, source: "src/app/(user)/layout.tsx" }],
    ["枠のスイッチが既に .replace を指す(同じファイル)", "src/app/admin/layout.tsx", { type: "1", write: "src/app/admin/_layout/AdminLayout.replace.tsx", keys: null, source: "src/app/admin/layout.tsx" }],
    ["既に置き換えた枠の既定の部品", "src/app/admin/_layout/AdminLayout.tsx", { type: "1", write: "src/app/admin/_layout/AdminLayout.replace.tsx", keys: null, source: "src/app/admin/layout.tsx" }],
    // 型 2
    ["plugs の点の上流の項目の上書き(overrideOf の鍵、隣の .override)", "src/domains/core/user/plugs/adminMenuItems/usersGeneral.ts", { type: "2", write: "src/domains/core/user/plugs/adminMenuItems/usersGeneral.override.ts", keys: ["hidden", "label", "icon", "allowRoles", "order", "category"], source: "src/domains/core/admin/extensionPoints.ts adminMenuItems" }],
    ["ロール", "src/domains/core/user/roles/editor.role.json", { type: "2", write: "src/domains/core/user/roles/editor.role.override.ts", keys: ["label", "hasProfile", "enabled"], source: "src/domains/core/user/extensionPoints.ts roleDefinitions" }],
    // プロフィールの登録(D376): 登録の上書きの点 entities より狭い対象の点 profileRegistrations が受ける
    ["プロフィールの登録", "src/domains/core/userProfile/entities/shopProfile/entity.json", { type: "2", write: "src/domains/core/userProfile/entities/shopProfile/entity.override.ts", keys: ["tags", "searchFields", "audit", "cache"], source: "src/domains/core/userProfile/extensionPoints.ts profileRegistrations" }],
    ["cron の task.ts", "src/app/api/cron/sweep/task.ts", { type: "2", write: "src/app/api/cron/sweep/task.override.ts", keys: ["schedule", "disabled"], source: "src/lib/cron/extensionPoints.ts cronTasks" }],
    ["cron(フォルダのどのファイルも task.override.ts)", "src/app/api/cron/sweep/route.ts", { type: "2", write: "src/app/api/cron/sweep/task.override.ts", keys: ["schedule", "disabled"], source: "src/lib/cron/extensionPoints.ts cronTasks" }],
    ["登録の entity.json", "src/domains/core/user/entities/user/entity.json", { type: "2", write: "src/domains/core/user/entities/user/entity.override.ts", keys: ["apiAccess", "cache"], source: "src/lib/domain/extensionPoints.ts entities" }],
    ["枠の宣言(作ったリポの frame.ts がある)", "src/app/(user)/frame.ts", { type: "2", write: "src/app/(user)/frame.override.ts", keys: ["layout", "page"], source: "src/app/(user)/frame.ts" }],
    ["枠の宣言(frame.ts が無い route = 空の基準)", "src/app/(user)/about/frame.ts", { type: "2", write: "src/app/(user)/about/frame.override.ts", keys: ["layout", "page"] }],
    // 型 3
    ["plugs の点に足す(差す側の自分の plugs/<点>/)", "src/domains/shop/plugs/adminMenuCategories/shop.ts", { type: "3", write: "src/domains/shop/plugs/adminMenuCategories/shop.ts", keys: null, source: "src/domains/core/admin/extensionPoints.ts adminMenuCategories" }],
    // 型 4
    ["core/<名前>.css ↔ 直下", "src/styles/core/palette.css", { type: "4", write: "src/styles/palette.css", keys: null, source: "src/styles/core/extensionPoints.ts rootStyles" }],
    ["閉じた lib の config", "src/lib/cron/config.ts", { type: "4", write: "src/config/lib/cron.config.ts", keys: null, source: "lib cron" }],
    ["src/config のファイル", "src/config/app/site.config.ts", { type: "4", write: "src/config/app/site.config.ts", keys: null, source: "src/lib/districtMap/extensionPoints.ts configValues" }],
    // 生成物
    ["生成器の出力(phase.json)", "src/registry/district-map.jsonl", { type: "generated", write: null, keys: null, source: "pnpm generate district-map" }],
    ["pnpm generate domain が毎回書く(直す元 = 主の登録の entity.json)", "src/domains/sample/entities/sample/drizzle.ts", { type: "generated", write: "src/domains/sample/entities/sample/entity.json", keys: null, source: "pnpm generate domain" }],
    ["pnpm generate domain が毎回書く(直す元 = wrappers/)", "src/domains/sample/services/server/sampleBase.ts", { type: "generated", write: "src/domains/sample/services/server/wrappers/", keys: null, source: "pnpm generate domain" }],
    ["管理画面の生成物(ルートのフォルダ → ドメイン)", "src/app/admin/(protected)/samples/_screen/loader.ts", { type: "generated", write: "src/domains/sample/entities/sample/entity.json", keys: null, source: "pnpm generate domain" }],
    // 型 5
    ["自分の版(self の行)", "repo.json", { type: "5", write: "repo.json", keys: null }],
    ["自分の版で、生成器がファイルの中の持ち分を書く(vercel.json の crons)", "vercel.json", { type: "5", write: "vercel.json", keys: null }],
    // どれでもない
    ["無いときだけ書く(上流の物)", "src/domains/sample/seed.ts", { type: "none", write: null, keys: null, order: "/order parent" }],
    ["pnpm generate registry が書く集める入口(generate: false のドメインも)", "src/domains/hand/entities/drizzle.ts", { type: "generated", write: null, keys: null, source: "pnpm generate registry" }],
    ["generate: false のドメイン(上流の物)", "src/domains/hand/entities/hand/drizzle.ts", { type: "none", write: null, keys: null, order: "/order parent" }],
    ["変える口が無い", "src/domains/core/user/user.ts", { type: "none", write: null, keys: null, order: "/order parent" }],
    ["services/server/ のファイル(上書きの対象の点が無い)", "src/domains/core/user/services/server/userService.ts", { type: "none", write: null, keys: null, order: "/order parent" }],
    ["置き場の宣言のフォルダでも直下に対が無い", "src/styles/core/theme.css", { type: "none", write: null, keys: null, order: "/order parent" }],
  ];
  for (const [label, path, expected] of ROWS) {
    test(`${label}: ${path}`, () => assert.deepEqual(pick(explain(path)), expected));
  }

  test("generated の欄(種類と別、D312): 生成器の名前・命令・範囲(ファイル丸ごと / part / 区画)", () => {
    assert.deepEqual(explain("src/registry/district-map.jsonl").generated, { generator: "district-map", command: "pnpm generate district-map", part: null, region: false });
    // self のファイルの持ち分(part)だけを生成器が書く: 種類は self(型 5)のまま、generated に生成器と持ち分
    assert.deepEqual(explain("vercel.json").generated, { generator: "cron", command: "pnpm generate cron", part: "crons", region: false });
    assert.equal(explain("repo.json").generated, null);
    assert.deepEqual(explain("src/registry/schemaRegistry.ts").generated, { generator: "registry", command: "pnpm generate registry", part: null, region: true });
    assert.deepEqual(explain("src/domains/sample/entities/sample/drizzle.ts").generated, { generator: "domain", command: "pnpm generate domain", part: null, region: false });
    assert.deepEqual(explain("src/domains/sample/entities/drizzle.ts").generated, { generator: "registry", command: "pnpm generate registry", part: null, region: false });
    assert.equal(explain("src/config/app/site.config.ts").generated, null);
  });

  test("own: fork・中間 Tier の物と足してよい新しいパス(generated は own より先)", () => {
    assert.deepEqual(pick(explain("src/domains/sample/seed.ts", "fork")), { type: "own", write: "src/domains/sample/seed.ts", keys: null });
    assert.deepEqual(pick(explain("src/domains/hand/entities/hand/drizzle.ts", "middle")), { type: "own", write: "src/domains/hand/entities/hand/drizzle.ts", keys: null });
    assert.equal(explain("src/domains/sample/entities/sample/drizzle.ts", "fork").type, "generated");
    assert.deepEqual(pick(explain("src/domains/game/game.ts", "missing", true)), { type: "own", write: "src/domains/game/game.ts", keys: null });
    assert.equal(explain("src/domains/core/user/new.ts", "missing", false).type, "none");
  });

  test("中間 Tier の物でも祖先の既定(*.default.*)と .claude/rules/service/ は own と答えない(CLAUDE.md multi-tier)", () => {
    assert.equal(explain("src/domains/core/couponIssuerGrant/services/server/programConfig.default.ts", "middle").type, "1");
    assert.equal(explain(".claude/rules/service/biz.md", "middle").type, "none");
    assert.equal(explain("src/domains/hand/entities/hand/drizzle.ts", "middle").type, "own", "ほかの中間 Tier の物は今どおり");
  });

  test("上流のドメインの plugs への新しいパスは、自分の plugs に足すと答える(core/change.md add items)", () => {
    const r = explain("src/domains/core/user/plugs/adminMenuItems/newItem.ts", "missing", true);
    assert.equal(r.type, "3");
    assert.equal(r.write, "<自分のドメイン か lib>/plugs/adminMenuItems/<名前>.ts");
  });

  test("generated の行の注記は読まない(生成器の宣言に無い生成物も同じ how)", () => {
    /** @type {Record<string, string>} */
    const small = { "src/lib/forkOwnership/intake.txt": "generated src/x/old.json  # 古い手書き: pnpm foo で作る\n", "src/x/old.json": "{}\n" };
    const v = explainView({ files: Object.keys(small), read: (path) => small[path] ?? null, intake: parseIntake(small["src/lib/forkOwnership/intake.txt"]).rules });
    const r = explainPath("src/x/old.json", v, { tier: "tier1", addable: false, parent: "parent" });
    assert.equal(r.type, "generated");
    assert.equal(r.how, "手で直さない。生成器で作り直す");
  });

  // このリポの木そのものの答え = Tier1 だけ(fork の status は tier1 にならない。仕組みは上の作り物の木で確かめる)
  test("このリポ(Tier1、HEAD の木)の代表のパス", (t) => {
    if (!readForkIdentity(REPO_ROOT).isTier1) {
      t.skip("このリポの木の答えの検査（Tier1 だけ。fork の status は tier1 にならない）");
      return;
    }
    const answer = whoOwns(REPO_ROOT, [
      "src/app/admin/_layout/AdminHeader.tsx",
      "src/app/(user)/layout.tsx",
      "src/app/admin/layout.tsx",
      "src/styles/core/palette.css",
      "src/lib/cron/config.ts",
      "src/domains/core/user/coreRoles/admin.role.json",
      "src/app/(user)/frame.ts",
      "src/app/(user)/(protected)/mypage/_screen/MyPageScreen.tsx",
      "src/domains/sample/entities/sample/drizzle.ts",
      "src/domains/sample/entities/drizzle.ts",
      "src/domains/core/user/services/server/userService.ts",
    ]);
    assert.equal(answer.status, "tier1");
    const typeOf = (/** @type {string} */ path) => {
      const result = resultOf(answer, path);
      return [result.type, result.write];
    };
    assert.deepEqual(typeOf("src/app/admin/_layout/AdminHeader.tsx"), ["1", "src/app/admin/_layout/AdminHeader.replace.tsx"]);
    assert.deepEqual(typeOf("src/app/(user)/layout.tsx"), ["1", "src/app/(user)/_layout/UserLayout.replace.tsx"]);
    assert.deepEqual(typeOf("src/app/admin/layout.tsx"), ["1", "src/app/admin/_layout/AdminLayout.replace.tsx"]);
    assert.deepEqual(typeOf("src/styles/core/palette.css"), ["4", "src/styles/palette.css"]);
    assert.deepEqual(typeOf("src/lib/cron/config.ts"), ["4", "src/config/lib/cron.config.ts"]);
    assert.deepEqual(typeOf("src/domains/core/user/coreRoles/admin.role.json"), ["2", "src/domains/core/user/coreRoles/admin.role.override.ts"]);
    assert.deepEqual(typeOf("src/app/(user)/frame.ts"), ["2", "src/app/(user)/frame.override.ts"]);
    assert.deepEqual(typeOf("src/app/(user)/(protected)/mypage/_screen/MyPageScreen.tsx"), ["1", "src/app/(user)/(protected)/mypage/_components/"]);
    assert.deepEqual(typeOf("src/domains/sample/entities/sample/drizzle.ts"), ["generated", "src/domains/sample/entities/sample/entity.json"]);
    assert.deepEqual(typeOf("src/domains/sample/entities/drizzle.ts"), ["generated", null], "集める入口は pnpm generate registry の生成物");
    assert.deepEqual(typeOf("src/domains/core/user/services/server/userService.ts"), ["none", null]);
  });
});
