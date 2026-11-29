// src/lib/domain/profile/profileDeclaration.mjs
// ロールごとのプロフィールの登録(D376)の読み方: 宣言 src/domains/core/userProfile/entities/<ロール ID>Profile/entity.json の鍵 profile。
// 生成器・検査(scripts)と実行時(src)が同じ 1 つを読む。素の JS(ファイルを開かない純関数)。scripts からは相対で node.mjs、src からは @/lib/domain
//
// プロフィールだけの事実は 1 つの鍵 profile: { role, tags } にまとめる(role = どのロールの物か、tags = 欄の札 → 欄の名前の一覧)。
// ユーザー 1 人 1 行の結び user_id(一意・users へ CASCADE)は宣言に書かず、この鍵から生成器が作る(PROFILE_USER_LINK)

import { toSnakeCase } from "../../stringCase/index.mjs";

/** entity.json のプロフィールの鍵 */
export const PROFILE_KEY = "profile";

/** プロフィールの登録が置かれるドメイン(フォルダ名) */
export const PROFILE_DOMAIN = "userProfile";

/**
 * ユーザーとの結び(宣言に書かない、生成器が作る列): 列 user_id(uuid、not null、一意)が users の id を指し、ユーザーを消すと消える
 * target = 指す登録名
 */
export const PROFILE_USER_LINK = Object.freeze({ column: "user_id", property: "userId", target: "user", onDelete: "CASCADE", unique: true, notNull: true });

/**
 * 登録の宣言がプロフィールか(鍵 profile を持つ)
 * @param {unknown} config entity.json
 * @returns {boolean}
 */
export function isProfileDeclaration(config) {
  return Boolean(config) && typeof config === "object" && /** @type {Record<string, unknown>} */ (config)[PROFILE_KEY] != null;
}

/**
 * プロフィールの登録のロール ID(プロフィールでなければ null)
 * @param {unknown} config entity.json
 * @returns {string | null}
 */
export function profileRoleOf(config) {
  if (!isProfileDeclaration(config)) return null;
  const role = /** @type {{ profile: { role?: unknown } }} */ (config).profile.role;
  return typeof role === "string" && role.length > 0 ? role : null;
}

/** ロールのプロフィールの登録名(createCrudService の registration、D127) @param {string} roleId */
export const profileRegistrationOf = (roleId) => `${roleId}Profile`;

/** ロールのプロフィールの物理の表の名前(<ロール ID の snake>_profiles) @param {string} roleId */
export const profileTableOf = (roleId) => `${toSnakeCase(roleId)}_profiles`;

/** ロールのプロフィールの単数形(entity.json の singular、<ロール ID の snake>_profile) @param {string} roleId */
export const profileSingularOf = (roleId) => `${toSnakeCase(roleId)}_profile`;
