// pnpm generate role の前の検査（何も書く前に止めるもの）。ロール設定の決まりを集め、全件を並べて例外にする。
// プロフィールの登録（entities/<ロール ID>Profile/entity.json、D376）の項目・札の検査はドメインの生成器（scripts/structure/domain/checks/profile.mjs）。
// ここはロールとプロフィールの登録の対応だけ。止めない食い違いは roleConfigWarnings（生成は進める）

import { roleIssues, roleWarnings } from "./role.mjs";

export { roleFolderIssues } from "./role.mjs";

/**
 * @typedef {object} RoleCheckInput
 * @property {string} fileName ロール設定のファイル名（例: admin.role.json）
 * @property {object} role ロール設定（上書き後）
 * @property {boolean} profileExists プロフィールの登録があるか
 * @property {string[]} [overrideProblems] 隣の上書きを読んだときの問題
 */

/**
 * @param {RoleCheckInput} input
 * @returns {string[]} [<file>] を前に付けた問題（空なら無し）
 */
export function roleConfigIssues({ fileName, role, profileExists, overrideProblems = [] }) {
  return [...overrideProblems, ...roleIssues({ fileName, role, profileExists }).map((issue) => `[${fileName}] ${issue}`)];
}

/** 問題があれば全件を並べて例外を投げる（pnpm generate role の入口） */
export function assertRoleConfig(input) {
  const issues = roleConfigIssues(input);
  if (issues.length > 0) throw new Error(issues.join("\n"));
}

/**
 * @param {RoleCheckInput} input
 * @returns {string[]} [<file>] を前に付けた警告
 */
export function roleConfigWarnings({ fileName, role, profileExists }) {
  return roleWarnings({ role, profileExists }).map((w) => `[${fileName}] ${w}`);
}

/**
 * プロフィールの登録だけあってロール設定が無いもの
 * @param {string[]} roleIds ロール設定のある ID
 * @param {string[]} profileIds プロフィールの登録のロール ID
 * @returns {string[]} 問題
 */
export function orphanProfileIssues(roleIds, profileIds) {
  const roles = new Set(roleIds);
  return profileIds.filter((id) => !roles.has(id)).map((id) => `[entities/${id}Profile/entity.json] ロール設定 ${id}.role.json がありません（ロールを作るかプロフィールの登録を消す）`);
}
