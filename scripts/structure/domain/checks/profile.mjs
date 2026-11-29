// 検査: ロールごとのプロフィールの登録（entities/<ロール ID>Profile/entity.json の鍵 profile、D376）の置き場・名前・項目・札。
// 型と入力欄の組・選択肢・既定値はドメインの検査（./fields.mjs、表は src/lib/domain/fields/fieldFormInputs.mjs の Neon）が同じ宣言を見る。
// プロフィール固有: 項目は 1 つ以上、既定値のキーは defaultValue（default は止める）、型は表にあるものだけ、メディア型（mediaUploader / mediaCollection）は使えない（プロフィールのテーブルはファイル台帳に未対応）、
// tags(鍵 profile の中)のキーは PROFILE_FIELD_TAGS、値は項目名か belongsTo / belongsToMany の fieldName。
// 置き場と名前: ドメイン userProfile の中、登録名 = <ロール ID>Profile、plural = <ロール ID の snake>_profiles、ロールがあること、ユーザーとの結び user_id を項目に書かないこと。
// 規則の正: src/domains/core/userProfile/README.md（プロフィール設定）

import { PROFILE_FIELD_TAGS } from "../../../../src/domains/core/userProfile/constants/fieldTags.mjs";
import { FIELD_TYPES, PROFILE_DOMAIN, PROFILE_USER_LINK, isCollectionFieldType, isMediaFieldType, profileRegistrationOf, profileRoleOf, profileSingularOf, profileTableOf } from "../../../../src/lib/domain/node.mjs";
import { toCamelCase } from "../../../../src/lib/stringCase/index.mjs";
import { fieldsWarnings } from "./fields.mjs";
import { profileRelationIssues } from "./profileRelations.mjs";

/** プロフィールのテーブルは Neon（型と入力欄の組はドメインの Neon の表で照らす） */
const asDomainConfig = (profile) => ({ dbEngine: "Neon", fields: profile.fields ?? [] });

/**
 * @param {object} profile プロフィール設定
 * @returns {string[]} 問題（空なら無し）
 */
export function profileFieldIssues(profile) {
  const issues = [];
  const fields = profile.fields;
  if (!Array.isArray(fields) || fields.length === 0) {
    issues.push("fields に項目を 1 つ以上書いてください");
    return issues;
  }
  fields.forEach((field, index) => {
    if (typeof field?.name !== "string" || field.name.length === 0) issues.push(`fields[${index}]: name を書いてください`);
    else if (!Object.hasOwn(FIELD_TYPES, String(field.fieldType))) {
      // 表に無い型は text 列・z.any() で生成が通り、列の型が黙って変わる（ドメインは forge の後の検査で止まる）
      issues.push(`fields "${field.name}": fieldType ${JSON.stringify(field.fieldType)} は型の表にありません（綴りを直してください）`);
    }
    else if (isMediaFieldType(field.fieldType) || isCollectionFieldType(field.fieldType)) {
      issues.push(`fields "${field.name}": fieldType "${field.fieldType}" はプロフィールでは使えません（ファイル台帳に未対応。用途を登録した別ドメインの列に置く）`);
    }
    // 生成器が読むのは defaultValue だけ。default と書くと黙って無視され、既定値の無い列になる
    if (field && typeof field === "object" && Object.hasOwn(field, "default")) {
      issues.push(`fields "${field.name ?? index}": キー "default" は使えません（既定値は defaultValue に書いてください。default は生成器が読まず黙って無視されます）`);
    }
  });
  return issues;
}

/**
 * tags: キーは PROFILE_FIELD_TAGS、値は項目名かリレーションの fieldName
 * @returns {string[]} 問題（空なら無し）
 */
export function profileTagIssues(profile) {
  const tags = profile.tags;
  if (tags === undefined) return [];
  if (tags === null || typeof tags !== "object" || Array.isArray(tags)) return ["tags は { タグ名: [項目名, ...] } のオブジェクトで書いてください"];
  const known = new Set(PROFILE_FIELD_TAGS);
  const names = new Set([
    ...(profile.fields ?? []).map((field) => field?.name),
    ...(profile.relations ?? []).map((relation) => relation?.fieldName),
  ]);
  const issues = [];
  for (const [tag, members] of Object.entries(tags)) {
    if (!known.has(tag)) {
      issues.push(`tags "${tag}" は知らないタグです（${[...known].join(" / ")}。足すときは src/domains/core/userProfile/constants/fieldTags.mjs）`);
      continue;
    }
    if (!Array.isArray(members)) {
      issues.push(`tags "${tag}" は項目名の配列で書いてください`);
      continue;
    }
    for (const member of members) {
      if (!names.has(member)) issues.push(`tags "${tag}" の ${JSON.stringify(member)} が fields の name にもリレーションの fieldName にもありません`);
    }
  }
  return issues;
}

/**
 * 止めない警告: 型と入力欄の組が表に無い、選択肢が要る入力欄に options が無い（ドメインと同じ）
 * @returns {string[]}
 */
export function profileWarnings(profile, registeredInputs = new Set()) {
  return fieldsWarnings(asDomainConfig(profile), registeredInputs);
}

/**
 * プロフィールの登録の置き場と名前(何も書く前に止める)
 * 型と入力欄の組・監査・入力部品の名前はドメインの検査(preflightIssues)が同じ宣言を見る。ここはプロフィールだけの決まり
 * @param {{ domain: string, registration: string, config: object, roles: Map<string, { hasProfile?: boolean }>, registeredInputs?: Set<string> }} input
 * @returns {string[]} 問題(空なら無し)
 */
export function profileDeclarationIssues({ domain, registration, config, roles, registeredInputs = new Set() }) {
  const role = profileRoleOf(config);
  if (role === null) return ["profile.role にロール ID を書いてください(例: \"contributor\")"];
  const issues = [];
  if (domain !== PROFILE_DOMAIN) issues.push(`プロフィールの登録は src/domains/core/${PROFILE_DOMAIN}/entities/ の下だけに置けます(今 ${domain})`);
  if (registration !== profileRegistrationOf(role)) issues.push(`登録名(フォルダ名)は ${profileRegistrationOf(role)} にしてください(profile.role ${role} から決まる。今 ${registration})`);
  if (config.plural !== profileTableOf(role)) issues.push(`plural は "${profileTableOf(role)}" にしてください(表の名前 = <ロール ID の snake>_profiles。今 ${JSON.stringify(config.plural)})`);
  if (config.singular !== profileSingularOf(role)) issues.push(`singular は "${profileSingularOf(role)}" にしてください(今 ${JSON.stringify(config.singular)})`);
  if (config.dbEngine !== "Neon") issues.push(`dbEngine は "Neon" にしてください(プロフィールの表は Neon。今 ${JSON.stringify(config.dbEngine)})`);
  if (!roles.has(role)) issues.push(`ロール ${role} の定義(${role}.role.json)がありません(ロールを作るかこの登録を消す)`);
  const userField = (config.fields ?? []).find((field) => [PROFILE_USER_LINK.column, PROFILE_USER_LINK.property].includes(field?.name) || toCamelCase(String(field?.name ?? "")) === PROFILE_USER_LINK.property);
  if (userField) issues.push(`fields に ${PROFILE_USER_LINK.column} を書かないでください(ユーザーとの結びは鍵 profile から生成器が作る)`);
  const profile = { fields: config.fields, tags: config.profile?.tags, relations: config.relations };
  return [...issues, ...profileFieldIssues(profile), ...profileRelationIssues(profile, registeredInputs), ...profileTagIssues(profile)];
}

/**
 * 止めない食い違い: ロールの hasProfile が true でない(プロフィールの登録はあるので表は作る。ロールの一覧の印だけが違う)
 * @param {{ config: object, roles: Map<string, { hasProfile?: boolean }> }} input
 * @returns {string[]}
 */
export function profileDeclarationWarnings({ config, roles }) {
  const role = profileRoleOf(config);
  if (role === null || !roles.has(role) || roles.get(role)?.hasProfile === true) return [];
  return [`ロール ${role} の hasProfile が true でないのにプロフィールの登録があります(表は作る。使うならロールの hasProfile を true に、使わないなら pnpm generate role -- --delete-profile ${role})`];
}
