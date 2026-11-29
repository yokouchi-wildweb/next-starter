#!/usr/bin/env node
// scripts/structure/role/generate.mjs
// ロール設定からファイルを生成するスクリプト(ロールの一覧と、プロフィールの登録から書くプロフィールの一覧だけ。
// プロフィールの表の一式とサービスの土台は登録 entities/<ロール ID>Profile/entity.json からドメインの生成器が書く、D376)
// 使い方: node generate.mjs <roleId> | node generate.mjs --all（coreRoles/・roles/ の全 *.role.json）
// 一覧の並び = 設定 user の roleOrder → 今の一覧 → 新しいロールは末尾（roleOrder.mjs）
// 書く前に checks/ の検査を通す（問題は全件並べて止める。警告は表示して進む）

import fs from "fs";
import path, { dirname } from "path";
import { fileURLToPath } from "url";
import { registeredRoleIds, writeProfileLists, writeRoleList } from "./generator/writeLists.mjs";
import { cleanupRole } from "./generator/cleanupRole.mjs";
import { assertRoleConfig, orphanProfileIssues, roleConfigIssues, roleConfigWarnings, roleFolderIssues } from "./checks/index.mjs";
import { readRoleOverride } from "./overrides.mjs";
import { findProfileRegistration, readProfileRegistrations } from "./profileRegistrations.mjs";
import { orderRoles, readRoleOrderSetting } from "./roleOrder.mjs";
import { addedRoleFileNames, coreRoleFileNames, findRoleFile, listRoleFiles, roleFileOf } from "./rolePaths.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../../..");

/**
 * ロール設定JSONを読み込む（隣の上書きを重ねる）
 * @returns {{ fileName: string, role: object, problems: string[] }}
 */
function loadRoleConfig(roleId) {
  const file = findRoleFile(roleId);
  if (!file) {
    throw new Error(`ロール設定が見つかりません: ${roleFileOf(roleId).filePath}`);
  }
  const { override, problems } = readRoleOverride(file);
  return { fileName: file.fileName, role: { ...JSON.parse(fs.readFileSync(file.filePath, "utf-8")), ...override }, problems };
}

/** 検査の入力（ロール設定のファイル名・上書き後の中身、プロフィールの登録があるか、上書きの問題） */
function loadCheckInput(roleId) {
  const { fileName, role, problems } = loadRoleConfig(roleId);
  return { fileName, role, profileExists: findProfileRegistration(role.id ?? roleId) !== null, overrideProblems: problems };
}

function printWarnings(warnings) {
  for (const warning of warnings) console.warn(`⚠ ${warning}`);
}

/**
 * メイン処理
 * @param {string} roleId - ロールID
 * @param {Object} options - オプション
 * @param {boolean} options.profileOnly - プロフィール生成のみ行う（ロール登録はスキップ）
 */
export default async function generate(roleId, options = {}) {
  const { profileOnly = false } = options;

  console.log(`\n=== ロール "${roleId}" の生成を開始 ===\n`);

  // ロール設定を読み込み、書く前に検査する（問題があれば全件を並べて止める）
  const placement = placementIssues();
  if (placement.length > 0) throw new Error(placement.join("\n"));
  const checkInput = loadCheckInput(roleId);
  assertRoleConfig(checkInput);
  printWarnings(roleConfigWarnings(checkInput));
  const roleConfig = checkInput.role;
  console.log(`ロール設定を読み込みました: ${roleConfig.label} (${roleConfig.id})`);

  // ロール登録（profileOnly でない場合のみ）
  if (!profileOnly) {
    // クリーンアップ（冪等性のため。一覧の行は外さない: 場所 = enum user_role の並び。プロフィールの登録は宣言なので消さない）
    console.log("\n[1/2] 既存エントリをクリーンアップ中...");
    cleanupRole(roleId, { includeProfile: false, deleteEntity: false, updateHasProfile: false, silent: true, keepInList: true });
    console.log("✓ クリーンアップ完了");

    console.log("\n[2/2] user/extensions/roles.ts を更新中...");
    writeRoleList(roleListOrder([...new Set([...registeredRoleIds(), roleConfig.id])]));
    console.log("✓ user/extensions/roles.ts を更新しました");
  } else {
    console.log("\n[1/2] user/extensions/roles.ts の更新をスキップ（プロフィールのみモード）");
  }

  // プロフィールの一覧は登録から毎回丸ごと書く（表の一式は pnpm generate domain が登録から書く）
  writeProfileLists();
  if (checkInput.profileExists) console.log("✓ userProfile/extensions/ のプロフィールの一覧を更新しました（表の一式: pnpm generate domain -- userProfile）");

  console.log(`\n=== 生成完了 ===\n`);
  console.log("次のステップ:");
  console.log("  pnpm db:push  # データベースに反映\n");
}

/** ファイルの置き場の問題（core ロールの置き場）。隣に対象の無い上書きは pnpm check extensions の孤立の検査（scripts/structure/extensions/orphans.mjs） */
const placementIssues = () => roleFolderIssues({ coreFileNames: coreRoleFileNames(), addedFileNames: addedRoleFileNames() });

const profileIds = () => readProfileRegistrations().map((row) => row.roleId);
const roleIdsOnDisk = () => listRoleFiles().map((file) => file.id).sort();

/**
 * 全 *.role.json とプロフィール設定を検査する（何も書かない。forge の事前検査も使う）
 * @param {string[]} [roleIds] 検査するロール（既定 = 全 *.role.json）
 * @returns {string[]} 問題（空なら無し）
 */
export function checkAllRoles(roleIds = roleIdsOnDisk()) {
  const placement = placementIssues();
  // 置き場が違うと読めないので、先にそれだけ返す
  if (placement.length > 0) return placement;
  const setting = readRoleOrderSetting(ROOT_DIR);
  const orderIssues = setting.problem !== undefined ? [setting.problem] : orderRoles({ setting: setting.order, listed: [], ids: roleIds, isCore: () => false }).problems;
  return [
    ...orderIssues,
    ...roleIds.flatMap((roleId) => roleConfigIssues(loadCheckInput(roleId))),
    ...orphanProfileIssues(roleIds, profileIds()),
  ];
}

/**
 * 一覧に載せるロールの並び(設定 user の roleOrder → 今の一覧 → 末尾)。設定の誤りは投げる、設定にあってロールの無い ID は 1 行で知らせて飛ばす
 * @param {string[]} ids 載せるロール
 */
function roleListOrder(ids) {
  const setting = readRoleOrderSetting(ROOT_DIR);
  if (setting.problem !== undefined) throw new Error(setting.problem);
  const { order, problems, skipped } = orderRoles({ setting: setting.order, listed: registeredRoleIds(), ids, isCore: (id) => roleFileOf(id).isCore });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  if (skipped.length > 0) console.warn(`⚠ 設定の roleOrder の ${skipped.join(", ")} はロールが無いので飛ばしました（消したロールなら roleOrder からも外す）`);
  return order;
}

/**
 * 全ロールを生成する。先に全ロールを検査し、どれか 1 つでも問題があれば何も書かずに止める。
 * 順 = 設定 user の roleOrder → 今の一覧 → 未登録のロール（コア先・ID 順）。一覧は先に 1 回その並びで書く
 */
export async function generateAll() {
  const placement = placementIssues();
  if (placement.length > 0) throw new Error(placement.join("\n"));
  const roleIds = roleListOrder(roleIdsOnDisk());
  const issues = checkAllRoles(roleIds);
  if (issues.length > 0) throw new Error(issues.join("\n"));
  writeRoleList(roleIds);
  for (const roleId of roleIds) await generate(roleId);
  console.log(`=== 全 ${roleIds.length} ロールの生成完了 ===`);
}

// 直接実行された場合
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];

  if (!arg) {
    console.error("使用方法: node generate.mjs <roleId> | node generate.mjs --all");
    console.error("例: node generate.mjs reviewer");
    process.exit(1);
  }

  const run = arg === "--all" ? generateAll() : generate(arg);
  run.catch((err) => {
    console.error("エラー:", err.message);
    process.exit(err.exitCode ?? 1);
  });
}
