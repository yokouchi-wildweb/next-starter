// ロールごとのプロフィールの登録(D376、src/domains/core/userProfile/entities/<ロール ID>Profile/entity.json の鍵 profile)の検査と生成:
// 置き場と名前の決まり・項目と札とリレーションの検査(前は pnpm generate role の検査)、生成は表の一式とサービスの土台だけで、
// ユーザーとの結び user_id は鍵から作る(宣言に書かない)、登録表の行は汎用の口を閉じる。実行: pnpm test scripts/structure/domain/tests/profileRegistration.test.mjs
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { profileDeclarationIssues, profileDeclarationWarnings, profileFieldIssues, profileTagIssues, profileWarnings } from "../checks/profile.mjs";
import { profileRelationIssues } from "../checks/profileRelations.mjs";
import { createWorkspace } from "../domain/workspace.mjs";
import { planGenerateAll } from "../pipeline/generateAll.mjs";
import { ALL_GENERATE_OPTIONS, PROFILE_CATEGORIES, generateTargets } from "../spec/categories.mjs";
import { accessOfDeclaration } from "../../registry/serviceRegistry/access.mjs";
import { serviceOfRegistration } from "../../registry/serviceRegistry/discover.mjs";
import { makeProject, removeAll } from "./helpers.mjs";

const cleanup = [];
after(() => removeAll(cleanup));
const SILENT = { log() {}, warn() {} };
const joined = (issues) => issues.join("\n");

/** 全部の検査を通るプロフィールの登録の宣言 */
const declaration = (extra = {}) => ({
  label: "審査プロフィール",
  singular: "reviewer_profile",
  plural: "reviewer_profiles",
  dbEngine: "Neon",
  idType: "uuid",
  useCreatedAt: true,
  useUpdatedAt: true,
  profile: { role: "reviewer", tags: { registration: ["nickname"], adminEdit: ["nickname", "rank", "approved"] } },
  fields: [
    { name: "nickname", label: "表示名", fieldType: "string", formInput: "textInput", required: true },
    { name: "rank", label: "ランク", fieldType: "enum", formInput: "select", options: [{ value: "a", label: "A" }], defaultValue: "a" },
    { name: "approved", label: "承認", fieldType: "boolean", formInput: "switchInput", column: { notNull: false } },
  ],
  ...extra,
});
const roles = new Map([["reviewer", { id: "reviewer", label: "審査", hasProfile: true }]]);
const input = (extra = {}) => ({ domain: "userProfile", registration: "reviewerProfile", config: declaration(), roles, ...extra });

test("置き場と名前: 良い例は通り、ドメイン・登録名・plural・singular・Neon・ロールの有無・user_id を手で書くのを止める", () => {
  assert.deepEqual(profileDeclarationIssues(input()), []);
  assert.match(joined(profileDeclarationIssues(input({ domain: "shop" }))), /src\/domains\/core\/userProfile\/entities\/ の下だけ/);
  assert.match(joined(profileDeclarationIssues(input({ registration: "reviewer" }))), /登録名\(フォルダ名\)は reviewerProfile/);
  assert.match(joined(profileDeclarationIssues(input({ config: declaration({ plural: "reviewers" }) }))), /plural は "reviewer_profiles"/);
  assert.match(joined(profileDeclarationIssues(input({ config: declaration({ singular: "reviewer" }) }))), /singular は "reviewer_profile"/);
  assert.match(joined(profileDeclarationIssues(input({ config: declaration({ dbEngine: "Firestore" }) }))), /dbEngine は "Neon"/);
  assert.match(joined(profileDeclarationIssues(input({ roles: new Map() }))), /ロール reviewer の定義\(reviewer\.role\.json\)がありません/);
  const handLink = declaration({ fields: [...declaration().fields, { name: "user_id", label: "ユーザー", fieldType: "uuid", formInput: "hidden" }] });
  assert.match(joined(profileDeclarationIssues(input({ config: handLink }))), /fields に user_id を書かないでください/);
  assert.match(joined(profileDeclarationIssues(input({ config: declaration({ profile: { tags: {} } }) }))), /profile\.role にロール ID/);
  assert.deepEqual(profileDeclarationWarnings({ config: declaration(), roles }), []);
  assert.match(joined(profileDeclarationWarnings({ config: declaration(), roles: new Map([["reviewer", { hasProfile: false }]]) })), /hasProfile が true でない/);
});

test("項目: 1 つ以上、表に無い型、メディア型は使えない、既定値は defaultValue だけ", () => {
  assert.match(joined(profileFieldIssues({ fields: [] })), /1 つ以上/);
  const issues = joined(
    profileFieldIssues({
      fields: [
        { name: "nick", fieldType: "nope", formInput: "textInput" },
        { name: "avatar", fieldType: "mediaUploader", formInput: "mediaUploader" },
        { name: "photos", fieldType: "mediaCollection", formInput: "mediaUploaderMulti" },
        { name: "flag", fieldType: "boolean", formInput: "switchInput", default: true },
      ],
    }),
  );
  assert.match(issues, /"nick": fieldType "nope" は型の表にありません/);
  assert.match(issues, /"avatar": fieldType "mediaUploader" はプロフィールでは使えません/);
  assert.match(issues, /"photos": fieldType "mediaCollection" はプロフィールでは使えません/);
  assert.match(issues, /"flag": キー "default" は使えません/);
  const warnings = joined(profileWarnings({ fields: [{ name: "pref", fieldType: "string", formInput: "select" }] }));
  assert.match(warnings, /"pref": formInput "select" に options/);
});

test("札: 知らない札、配列でない値、項目名にもリレーションの fieldName にも無い名前", () => {
  const fields = declaration().fields;
  const issues = joined(profileTagIssues({ fields, tags: { admin: ["nickname"], selfEdit: "nickname", registration: ["missing"] } }));
  assert.match(issues, /tags "admin" は知らないタグ/);
  assert.match(issues, /tags "selfEdit" は項目名の配列/);
  assert.match(issues, /tags "registration" の "missing"/);
  assert.match(joined(profileTagIssues({ fields, tags: [] })), /オブジェクトで書いてください/);
});

test("リレーション: 種類、fieldName、fieldType は uuid だけ、onDelete の値と SET_NULL × required、formInput", () => {
  const issues = joined(
    profileRelationIssues({
      relations: [
        { domain: "a", relationType: "hasMany", fieldName: "a_ids" },
        { domain: "b", relationType: "belongsTo" },
        { domain: "c", relationType: "belongsTo", fieldName: "c_id", fieldType: "string" },
        { domain: "d", relationType: "belongsTo", fieldName: "d_id", onDelete: "NO_ACTION" },
        { domain: "e", relationType: "belongsTo", fieldName: "e_id", onDelete: "SET_NULL", required: true },
        { domain: "f", relationType: "belongsToMany", fieldName: "f_ids", formInput: "select" },
      ],
    }),
  );
  assert.match(issues, /"a": relationType "hasMany"/);
  assert.match(issues, /"b": fieldName/);
  assert.match(issues, /"c": fieldType "string" は使えません/);
  assert.match(issues, /"d": onDelete "NO_ACTION"/);
  assert.match(issues, /"e": onDelete "SET_NULL" は required: true と両立しません/);
  assert.match(issues, /"f": formInput "select"/);
});

test("生成: 表の一式とサービスの土台だけ(手動で全カテゴリを選んでも)、user_id は鍵から、NULL を許す列は column.notNull: false", () => {
  assert.deepEqual(PROFILE_CATEGORIES, ["entities"]);
  assert.deepEqual(Object.entries(generateTargets(declaration(), { profile: true })).filter(([, on]) => on).map(([category]) => category), ["entities"]);
  const root = makeProject({ registrations: { "core/userProfile/reviewerProfile": declaration() }, cleanup });
  fs.writeFileSync(path.join(root, "src/domains/core/userProfile/domain.json"), JSON.stringify({ domainConfigVersion: "2.0", label: "プロフィール" }));
  fs.mkdirSync(path.join(root, "src/domains/core/user/roles"), { recursive: true });
  fs.writeFileSync(path.join(root, "src/domains/core/user/roles/reviewer.role.json"), JSON.stringify({ id: "reviewer", label: "審査", category: "user", hasProfile: true }));
  fs.writeFileSync(path.join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: { paths: { "@/domains/userProfile/*": ["./src/domains/core/userProfile/*"] } } }));
  for (const gen of [null, ALL_GENERATE_OPTIONS]) {
    const { plans } = planGenerateAll(createWorkspace(root), ["userProfile"], gen, null, SILENT);
    const rel = (output) => path.relative(root, output.path).split(path.sep).join("/");
    const files = new Map(plans.flatMap((plan) => plan.outputs.filter((o) => o.kind === "file").map((o) => [rel(o), o.content])));
    const dir = "src/domains/core/userProfile";
    assert.deepEqual(
      [...files.keys()].sort(),
      [
        `${dir}/entities/index.ts`,
        ...["drizzle", "fieldConstants", "fieldTypes", "form", "model", "presenters", "schema"].map((kind) => `${dir}/entities/reviewerProfile/${kind}.ts`),
        `${dir}/services/server/reviewerProfileBase.ts`,
      ].sort(),
    );
    const drizzle = files.get(`${dir}/entities/reviewerProfile/drizzle.ts`);
    assert.match(drizzle, /export const ReviewerProfileTable = pgTable\("reviewer_profiles"/);
    assert.match(drizzle, /userId: uuid\("user_id"\)\s*\.notNull\(\)\s*\.unique\(\)\s*\.references\(\(\) => UserTable\.id, \{ onDelete: "cascade" \}\)/);
    assert.match(drizzle, /approved: boolean\("approved"\),/, "column.notNull: false の真偽は NULL を許し既定値なし");
    assert.match(files.get(`${dir}/services/server/reviewerProfileBase.ts`), /export const reviewerProfileBase = createProfileBase\(ReviewerProfileTable, \{\n {2}registration: "reviewerProfile",\n\}\);/);
  }
});

test("登録表の行: サービスは土台 <登録名>Base、access は宣言の apiAccess によらず汎用の口を閉じる(INTERNAL_ONLY、管理データ操作も none)", () => {
  assert.deepEqual(serviceOfRegistration("reviewerProfile", declaration()), { file: "reviewerProfileBase", export: "reviewerProfileBase" });
  const closed = { read: "none", write: "none", operations: { truncateAll: "none", export: "none", import: "none" } };
  assert.deepEqual(accessOfDeclaration(declaration()), closed);
  assert.deepEqual(accessOfDeclaration(declaration({ apiAccess: { read: "public", write: "authenticated" } })), closed);
});

test("ロール user のプロフィール(登録名 userProfile = ドメイン名): 主の登録にならず、登録名で生成する", () => {
  const user = declaration({ label: "会員プロフィール", singular: "user_profile", plural: "user_profiles", profile: { role: "user", tags: {} } });
  const root = makeProject({ registrations: { "core/userProfile/userProfile": user }, cleanup });
  fs.writeFileSync(path.join(root, "src/domains/core/userProfile/domain.json"), JSON.stringify({ domainConfigVersion: "2.0", label: "プロフィール" }));
  fs.mkdirSync(path.join(root, "src/domains/core/user/coreRoles"), { recursive: true });
  fs.writeFileSync(path.join(root, "src/domains/core/user/coreRoles/user.role.json"), JSON.stringify({ id: "user", label: "一般", category: "user", hasProfile: true }));
  fs.writeFileSync(path.join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: { paths: { "@/domains/userProfile/*": ["./src/domains/core/userProfile/*"] } } }));
  assert.deepEqual(profileDeclarationIssues({ domain: "userProfile", registration: "userProfile", config: user, roles: new Map([["user", { hasProfile: true }]]) }), []);
  const { plans } = planGenerateAll(createWorkspace(root), ["userProfile"], null, null, SILENT);
  assert.deepEqual(plans.map((plan) => plan.domain), ["userProfile/userProfile"]);
  const rel = (output) => path.relative(root, output.path).split(path.sep).join("/");
  const files = plans.flatMap((plan) => plan.outputs.filter((o) => o.kind === "file").map(rel));
  assert.ok(files.includes("src/domains/core/userProfile/entities/userProfile/drizzle.ts"));
  assert.ok(files.includes("src/domains/core/userProfile/services/server/userProfileBase.ts"));
});

test("上書き entity.override.ts(D376): searchFields・audit はサービスの土台へ、tags は検査に重なる。字面でない・形の違う値と、上書き後の札の誤りは止める", () => {
  const root = makeProject({ registrations: { "core/userProfile/reviewerProfile": declaration() }, cleanup });
  fs.writeFileSync(path.join(root, "src/domains/core/userProfile/domain.json"), JSON.stringify({ domainConfigVersion: "2.0", label: "プロフィール" }));
  fs.mkdirSync(path.join(root, "src/domains/core/user/roles"), { recursive: true });
  fs.writeFileSync(path.join(root, "src/domains/core/user/roles/reviewer.role.json"), JSON.stringify({ id: "reviewer", label: "審査", category: "user", hasProfile: true }));
  fs.writeFileSync(path.join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: { paths: { "@/domains/userProfile/*": ["./src/domains/core/userProfile/*"] } } }));
  const overridePath = path.join(root, "src/domains/core/userProfile/entities/reviewerProfile/entity.override.ts");
  const base = () => {
    const { plans } = planGenerateAll(createWorkspace(root), ["userProfile"], null, null, SILENT);
    return plans.flatMap((plan) => plan.outputs).find((o) => o.path.endsWith("reviewerProfileBase.ts")).content;
  };
  fs.writeFileSync(
    overridePath,
    'import type { ProfileOverride } from "../../types";\n\nexport const entityOverride = {\n  searchFields: ["nickname"],\n  tags: { selfEdit: ["nickname"] },\n  audit: { targetType: "reviewerProfile", actionPrefix: "reviewer_profile", trackedFields: ["nickname"] },\n} satisfies ProfileOverride;\n',
  );
  const written = base();
  assert.match(written, /defaultSearchFields: \["nickname"\],/);
  assert.match(written, /audit: \{ enabled: true, targetType: "reviewerProfile", actionPrefix: "reviewer_profile", trackedFields: \["nickname"\][^}]*recorder: auditLogger \}/);
  assert.match(written, /import \{ auditLogger \} from "@\/domains\/core\/auditLog\/services\/server";/);
  const stops = (text, pattern) => {
    fs.writeFileSync(overridePath, text);
    assert.throws(() => planGenerateAll(createWorkspace(root), ["userProfile"], null, null, SILENT), pattern);
  };
  stops('const x = ["a"];\nexport const entityOverride = { searchFields: x };\n', /entity\.override\.ts: entityOverride\.searchFields は字面で書いてください/);
  stops('export const entityOverride = { searchFields: "nickname" };\n', /entityOverride\.searchFields は 文字列の配列/);
  stops('export const entityOverride = { tags: { selfEdit: ["missing"] } };\n', /tags "selfEdit" の "missing"/);
  stops('export const entityOverride = { audit: { targetType: "x" } };\n', /audit\.actionPrefix/);
  fs.writeFileSync(overridePath, "// 親の上書きを外す\n");
  assert.doesNotMatch(base(), /defaultSearchFields|audit/);
});
