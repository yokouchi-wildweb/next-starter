// .notices/20261129-200755-profile-registration.profiles.mjs の検査(読み書きは一時の木、宣言から表を組む生成器と参照先の表はこのリポジトリの物、
// 今の表は生成器が組む表で作る: 古い生成器が書いた表と同じ形)。実行: pnpm test .notices/20261129-200755-profile-registration.profiles.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { makeTempDir, renderExpected } from "../scripts/structure/domain-tables/tables.mjs";
import { profileOverrideOf } from "../scripts/structure/domain/domain/declarationOf.mjs";
import { declarationOf, planProfiles, writePlan } from "./20261129-200755-profile-registration.profiles.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tempDir = makeTempDir();
const trees = [];
after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
  for (const tree of trees) fs.rmSync(tree, { recursive: true, force: true });
});

const P = "src/domains/core/userProfile";
const MARK = "// 生成物・編集不可: pnpm generate role が src/domains/core/userProfile/profiles/user.profile.json から生成する\n";

/** 一時の木: 道 → 中身(object は JSON) */
function makeTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "profiles-"));
  trees.push(root);
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  return root;
}
const has = (root, file) => fs.existsSync(path.join(root, file));
const text = (root, file) => fs.readFileSync(path.join(root, file), "utf8");

/** oripa-do の user.profile.json の形(一部) */
const userProfile = {
  roleId: "user",
  fields: [
    { name: "last_name", label: "姓", fieldType: "string", formInput: "textInput", required: false, maxLength: 50, placeholder: "山田" },
    { name: "is_address_completed", label: "住所入力完了", fieldType: "boolean", formInput: "none", required: false, defaultValue: false },
    { name: "memo", label: "メモ", fieldType: "string", formInput: "textarea", nullable: true },
  ],
  tags: { registration: [], selfEdit: [], adminEdit: ["last_name"] },
  audit: { enabled: true, targetType: "userProfile", actionPrefix: "user_profile", trackedFields: ["lastName"], bulkMode: "detail", retentionDays: 730 },
};
const userRole = { id: "user", label: "一般", category: "user", hasProfile: false };

/** 古いフォルダ(印つきの生成物)。drizzle / schema / model / index */
const oldUserFolder = {
  [`${P}/entities/profiles/user/drizzle.ts`]: `${MARK}export const UserProfileTable = {};\n`,
  [`${P}/entities/profiles/user/schema.ts`]: `${MARK}export const UserProfileSchema = {};\nexport type UserProfileData = {};\n`,
  [`${P}/entities/profiles/user/model.ts`]: `${MARK}export type UserProfileModel = {};\n`,
  [`${P}/entities/profiles/user/index.ts`]: `${MARK}export * from "./drizzle";\nexport * from "./schema";\nexport * from "./model";\n`,
  [`${P}/entities/profiles/package.json`]: { sideEffects: false },
};

/** 今の表 = 宣言から生成器が組む表(古い生成器が書いた表と同じ形) */
const runningOf = async (declaration, registration) =>
  (await renderExpected(repoRoot, { domain: "userProfile", registration, dir: `${P}/entities/${registration}`, config: declaration, table: declaration.plural }, tempDir)).table;

test("fork の user: 宣言・入口の import を種類へ分け、古いフォルダを消し、2 度目は「済み」", async () => {
  const root = makeTree({
    [`${P}/profiles/user.profile.json`]: userProfile,
    "src/domains/core/user/coreRoles/user.role.json": userRole,
    ...oldUserFolder,
    "src/domains/shippingRequest/logic.ts": [
      'import { UserProfileTable } from "@/domains/core/userProfile/entities/profiles/user/drizzle";',
      'import { UserProfileSchema, type UserProfileModel } from "@/domains/core/userProfile/entities/profiles/user";',
      'import type { UserProfileData } from "../core/userProfile/entities/profiles/user/schema";',
      "export const x = [UserProfileTable, UserProfileSchema];",
      "export type Y = UserProfileModel | UserProfileData;",
      "",
    ].join("\n"),
    "src/registry/schemaRegistry.ts": 'export * from "@/domains/core/userProfile/entities/profiles/user/drizzle";\n',
  });
  const expected = declarationOf(userProfile, userRole);
  const running = await runningOf(expected, "userProfile");
  const plan = await planProfiles({ root, repoRoot, tempDir, loadRunning: async (role) => (role === "user" ? running : null) });
  assert.deepEqual(plan.stops, []);
  const entity = JSON.parse(plan.writes[`${P}/entities/userProfile/entity.json`]);
  assert.equal(entity.label, "一般プロフィール");
  assert.equal(entity.singular, "user_profile");
  assert.equal(entity.plural, "user_profiles");
  assert.deepEqual(entity.profile, { role: "user", tags: userProfile.tags });
  assert.deepEqual(entity.audit, userProfile.audit);
  assert.deepEqual(entity.fields[2], { name: "memo", label: "メモ", fieldType: "string", formInput: "textarea", column: { notNull: false } }, "nullable: true → column");
  assert.equal(JSON.stringify(entity).includes("nullable"), false);
  writePlan(root, plan);
  assert.equal(has(root, `${P}/profiles/user.profile.json`), false);
  assert.equal(has(root, `${P}/entities/profiles`), false, "古いフォルダは package.json ごと消える");
  assert.equal(
    text(root, "src/domains/shippingRequest/logic.ts"),
    [
      'import { UserProfileTable } from "@/domains/core/userProfile/entities/userProfile/drizzle";',
      'import { UserProfileSchema } from "@/domains/core/userProfile/entities/userProfile/schema";',
      'import { type UserProfileModel } from "@/domains/core/userProfile/entities/userProfile/model";',
      'import type { UserProfileData } from "../core/userProfile/entities/userProfile/schema";',
      "export const x = [UserProfileTable, UserProfileSchema];",
      "export type Y = UserProfileModel | UserProfileData;",
      "",
    ].join("\n"),
  );
  assert.equal(text(root, "src/registry/schemaRegistry.ts"), 'export * from "@/domains/core/userProfile/entities/userProfile/drizzle";\n');
  const again = await planProfiles({ root, repoRoot, tempDir, loadRunning: async () => null });
  assert.deepEqual(again, { lines: ["移すプロフィールはありません(済み)"], stops: [], writes: {}, removes: [] });
});

test("一度も作り直されていない表: 今の表が NULL を許す列は column { notNull: false } を足して照らしの差 0", async () => {
  const profile = { roleId: "user", fields: [{ name: "is_approved", label: "承認", fieldType: "boolean", formInput: "switchInput" }], tags: {} };
  const root = makeTree({ [`${P}/profiles/user.profile.json`]: profile, "src/domains/core/user/coreRoles/user.role.json": userRole, ...oldUserFolder });
  const base = declarationOf(profile, userRole);
  const running = await runningOf({ ...base, fields: [{ ...base.fields[0], column: { notNull: false } }] }, "userProfile");
  const plan = await planProfiles({ root, repoRoot, tempDir, loadRunning: async () => running });
  assert.deepEqual(plan.stops, []);
  assert.deepEqual(JSON.parse(plan.writes[`${P}/entities/userProfile/entity.json`]).fields[0].column, { notNull: false });
  assert.match(plan.lines[0], /NULL を許す列: is_approved/);
});

test("上書き: export const override → entity.override.ts の entityOverride(同じ鍵と値、114 の読み手が読める)", async () => {
  const root = makeTree({
    [`${P}/profiles/user.profile.json`]: userProfile,
    [`${P}/profiles/user.profile.override.ts`]: 'import type { ProfileOverride } from "../types";\n\nexport const override: ProfileOverride = {\n  tags: { selfEdit: ["last_name"] },\n  searchFields: ["last_name"],\n};\n',
    "src/domains/core/user/coreRoles/user.role.json": userRole,
    ...oldUserFolder,
  });
  const running = await runningOf(declarationOf(userProfile, userRole), "userProfile");
  const plan = await planProfiles({ root, repoRoot, tempDir, loadRunning: async () => running });
  assert.deepEqual(plan.stops, []);
  const override = plan.writes[`${P}/entities/userProfile/entity.override.ts`];
  assert.match(override, /export const entityOverride = \{/);
  assert.deepEqual(profileOverrideOf(override), { override: { tags: { selfEdit: ["last_name"] }, searchFields: ["last_name"] }, problems: [] });
  assert.ok(plan.removes.includes(`${P}/profiles/user.profile.override.ts`));
});

test("上流から来た登録(contributorProfile)を読む import も書き換える(名前は新しいフォルダのファイルから)", async () => {
  const root = makeTree({
    [`${P}/entities/contributorProfile/drizzle.ts`]: "export const ContributorProfileTable = {};\n",
    [`${P}/entities/contributorProfile/schema.ts`]: "export const ContributorProfileSchema = {};\n",
    "src/domains/mine/a.ts": 'import { ContributorProfileTable, ContributorProfileSchema } from "@/domains/core/userProfile/entities/profiles/contributor/index";\n',
  });
  const plan = await planProfiles({ root, repoRoot, tempDir, loadRunning: async () => null });
  assert.deepEqual(plan.stops, []);
  assert.equal(
    plan.writes["src/domains/mine/a.ts"],
    'import { ContributorProfileTable } from "@/domains/core/userProfile/entities/contributorProfile/drizzle";\nimport { ContributorProfileSchema } from "@/domains/core/userProfile/entities/contributorProfile/schema";\n',
  );
});

test("項目の知らない鍵(oripa-do の user の maxLength)は写さず、項目ごとに計画に出し、止めない(受信箱の注文 20261130-105331)", async () => {
  const profile = { ...userProfile, fields: userProfile.fields.map((field) => (field.name === "last_name" ? { ...field, maxLength: 50 } : field)) };
  const root = makeTree({ [`${P}/profiles/user.profile.json`]: profile, "src/domains/core/user/coreRoles/user.role.json": userRole, ...oldUserFolder });
  const running = await runningOf(declarationOf(userProfile, userRole), "userProfile");
  const plan = await planProfiles({ root, repoRoot, tempDir, loadRunning: async () => running });
  assert.deepEqual(plan.stops, []);
  const entity = JSON.parse(plan.writes[`${P}/entities/userProfile/entity.json`]);
  assert.equal(Object.hasOwn(entity.fields[0], "maxLength"), false);
  assert.equal(entity.fields[0].placeholder, "山田", "知っている鍵はそのまま");
  assert.ok(plan.lines.some((line) => line.includes("fields[0] last_name: 消した鍵 maxLength")), plan.lines.join("\n"));
});

test("止める: 知らない鍵・ロールが無い・書く先がある・印の無いファイル・入口の * as・照らしの差。何も書かない", async () => {
  const cases = [
    [{ [`${P}/profiles/user.profile.json`]: { ...userProfile, hasProfile: true } }, /知らない鍵 hasProfile/],
    [{ [`${P}/profiles/user.profile.json`]: userProfile, "src/domains/core/user/coreRoles/user.role.json": null }, /ロール user の定義/],
    [{ [`${P}/profiles/user.profile.json`]: userProfile, [`${P}/entities/userProfile/entity.json`]: {} }, /書く先 .* が既にあります/],
    [{ [`${P}/profiles/user.profile.json`]: userProfile, [`${P}/entities/profiles/user/helper.ts`]: "export const h = 1;\n" }, /印の無いファイル/],
    [{ [`${P}/profiles/user.profile.json`]: userProfile, "src/x.ts": 'import * as P from "@/domains/core/userProfile/entities/profiles/user";\n' }, /種類へ分けられません/],
    [{ [`${P}/profiles/user.profile.json`]: { ...userProfile, fields: userProfile.fields.slice(0, 1) } }, /今の表と違います/],
  ];
  const running = await runningOf(declarationOf(userProfile, userRole), "userProfile");
  for (const [files, pattern] of cases) {
    const tree = { "src/domains/core/user/coreRoles/user.role.json": userRole, ...oldUserFolder, ...files };
    for (const [file, value] of Object.entries(tree)) if (value === null) delete tree[file];
    const root = makeTree(tree);
    const plan = await planProfiles({ root, repoRoot, tempDir, loadRunning: async () => running });
    assert.ok(plan.stops.some((stop) => pattern.test(stop)), `${pattern}: ${plan.stops.join(" | ")}`);
    assert.throws(() => writePlan(root, plan), /止めがある/);
    assert.ok(has(root, `${P}/profiles/user.profile.json`), "何も消さない");
  }
});
