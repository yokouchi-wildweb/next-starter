// scripts/structure/role/tests/checks.test.mjs
// pnpm generate role の前の検査（checks/ の role と index の集約）の契約テスト。プロフィールの登録の項目・札・リレーションの検査は
// ドメインの生成器の側(scripts/structure/domain/tests/profileRegistration.test.mjs)。
// 良い例は止めず、悪い例は理由の文で止める（または警告だけにする）ことを確かめる。実行: pnpm test scripts/structure/role/tests/checks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { orphanProfileIssues, roleConfigIssues, roleConfigWarnings } from "../checks/index.mjs";
import { roleFolderIssues, roleIssues } from "../checks/role.mjs";
import { readForkIdentity } from "../../../../src/lib/forkOwnership/node.mjs";

const role = (extra = {}) => ({ id: "reviewer", label: "審査", category: "user", hasProfile: true, ...extra });

const joined = (issues) => issues.join("\n");
const input = (extra = {}) => ({ fileName: "reviewer.role.json", role: role(), profileExists: true, ...extra });

test("良い例: どの検査も止めず、警告も出さない", () => {
  assert.deepEqual(roleConfigIssues(input()), []);
  assert.deepEqual(roleConfigWarnings(input()), []);
  assert.deepEqual(roleConfigIssues({ fileName: "admin.role.json", role: role({ id: "admin", category: "admin", hasProfile: false }), profileExists: false }), []);
});

test("ロール: ID の形、ファイル名、isCore の廃止、category、hasProfile の有無", () => {
  assert.match(joined(roleIssues({ fileName: "Reviewer.role.json", role: role({ id: "Reviewer" }), profileExists: true })), /id "Reviewer"/);
  assert.match(joined(roleIssues({ fileName: "_x.role.json", role: role({ id: "_x" }), profileExists: true })), /id "_x"/);
  assert.match(joined(roleIssues({ fileName: "_reviewer.role.json", role: role(), profileExists: true })), /reviewer\.role\.json にしてください/);
  assert.match(joined(roleIssues({ fileName: "reviewer.role.json", role: role({ isCore: false }), profileExists: true })), /isCore は廃止/);
  assert.match(joined(roleIssues({ fileName: "reviewer.role.json", role: role({ category: "staff" }), profileExists: true })), /category は "user" か "admin"/);
  assert.match(joined(roleIssues({ fileName: "reviewer.role.json", role: role({ hasProfile: undefined }), profileExists: true })), /hasProfile は true か false/);
});

test("ロールとプロフィール: hasProfile true で登録が無いと止め、false で登録があるのは警告だけ。ロールの無い登録は止める", () => {
  assert.match(joined(roleConfigIssues(input({ profileExists: false }))), /hasProfile: true ですがプロフィールの登録 src\/domains\/core\/userProfile\/entities\/reviewerProfile\/entity\.json がありません/);
  const off = input({ role: role({ hasProfile: false }) });
  assert.deepEqual(roleConfigIssues(off), []);
  assert.match(joined(roleConfigWarnings(off)), /hasProfile: false ですがプロフィールの登録/);
  assert.match(joined(orphanProfileIssues(["admin", "user"], ["user", "contributor"])), /\[entities\/contributorProfile\/entity\.json\] ロール設定 contributor\.role\.json がありません/);
});

test("集約: 問題を全件並べ、ファイル名を付ける", () => {
  const issues = roleConfigIssues({ fileName: "x.role.json", role: { id: "x" }, profileExists: false });
  assert.ok(issues.length >= 2);
  assert.ok(issues.every((issue) => issue.startsWith("[x.role.json] ")));
});

test("置き場: coreRoles/ は上流の 3 つだけ・欠けは止める、roles/ に core の ID は置けない", () => {
  const core = ["admin.role.json", "user.role.json", "debugger.role.json"];
  assert.deepEqual(roleFolderIssues({ coreFileNames: core, addedFileNames: ["editor.role.json"] }), []);
  assert.match(joined(roleFolderIssues({ coreFileNames: [...core, "x.role.json"], addedFileNames: [] })), /\[coreRoles\/x\.role\.json\] coreRoles\/ は/);
  assert.match(joined(roleFolderIssues({ coreFileNames: ["admin.role.json", "user.role.json"], addedFileNames: [] })), /coreRoles\/debugger\.role\.json\] core ロールの設定がありません/);
  assert.match(joined(roleFolderIssues({ coreFileNames: core, addedFileNames: ["user.role.json"] })), /\[roles\/user\.role\.json\] core ロールと同じ ID/);
});

test("実リポジトリ: core 3 ロールの値は移す前と同じ、一覧の並び（= DB の enum user_role の順）は変えない(並びは Tier1 だけ)", (t) => {
  const repo = path.resolve(import.meta.dirname, "../../../..");
  const read = (id) => JSON.parse(fs.readFileSync(path.join(repo, "src/domains/core/user/coreRoles", `${id}.role.json`), "utf8"));
  assert.deepEqual(read("admin"), { id: "admin", label: "管理者", category: "admin", description: "システム全体を管理できる", hasProfile: false, enabled: true });
  assert.deepEqual(read("user"), { id: "user", label: "一般", category: "user", description: "一般ユーザー", hasProfile: false, enabled: true });
  assert.deepEqual(read("debugger"), { id: "debugger", label: "デバッガー", category: "user", description: "メンテナンスモードをバイパスしてユーザーアプリを使用可能", hasProfile: false, enabled: true });
  if (!readForkIdentity(repo).isTier1) {
    t.skip("ロールの一覧の並びの検査（Tier1 だけ。fork の並びは自分の DB の enum user_role に従う）");
    return;
  }
  const list = fs.readFileSync(path.join(repo, "src/domains/core/user/extensions/roles.ts"), "utf8");
  assert.deepEqual([...list.matchAll(/^ {2}(\w+)Role as RoleConfig,$/gm)].map((m) => m[1]), ["admin", "user", "editor", "debugger", "contributor"]);
});

