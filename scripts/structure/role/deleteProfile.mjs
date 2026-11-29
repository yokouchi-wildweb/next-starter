#!/usr/bin/env node
// scripts/structure/role/deleteProfile.mjs
// 使い方: pnpm generate role -- --delete-profile <roleId> --confirm <roleId> [-i]
// 既定は対話なし: --confirm に同じ ID を渡したときだけ消す。-i のときだけ今までの対話（選択・確認）
// プロフィールの登録（entities/<roleId>Profile/ = 宣言 entity.json と表の一式、サービスの土台 services/server/<登録名>Base.ts、D376）を消し、
// ロールの hasProfile を false にする。fork で親の持ち物の登録は消さない（hasProfile を上書きで false にするだけ）

import path from "path";
import { fileURLToPath } from "url";
import inquirer from "inquirer";
import { failUsage, parseRoleOpsArgs } from "./cliArgs.mjs";
import { findRoleFile, parentOwns } from "./rolePaths.mjs";
import { cleanupProfile } from "./generator/cleanupProfile.mjs";
import { findProfileRegistration, rolesWithProfile } from "./profileRegistrations.mjs";


const prompt = inquirer.createPromptModule();
const USAGE = "pnpm generate role -- --delete-profile <roleId> --confirm <roleId> [-i]";

/**
 * メイン処理
 */
export default async function deleteProfile(roleIdArg, options = {}) {
  const { interactive = false } = options;
  console.log("\n=== プロフィール削除 ===\n");

  // プロフィール設定があるロールを取得
  const roles = rolesWithProfile(findRoleFile);

  if (roles.length === 0) {
    console.log("プロフィールの登録が見つかりません。");
    process.exitCode = 1;
    return;
  }

  let selectedRoleId = roleIdArg;

  // 引数がない場合は選択（-i のときだけ）
  if (!selectedRoleId && !interactive) {
    failUsage("ロール ID を指定してください（選んで消すなら -i）", USAGE);
    return;
  }
  if (selectedRoleId && !roles.some((role) => role.id === selectedRoleId)) {
    console.log(`エラー: "${selectedRoleId}" のプロフィールの登録が見つかりません。`);
    process.exitCode = 1;
    return;
  }
  if (!selectedRoleId) {
    const { selected } = await prompt({
      type: "list",
      name: "selected",
      message: "削除するプロフィールを選択:",
      choices: roles.map((role) => ({
        name: `${role.label} (${role.id}) [${role.fieldCount}フィールド]${role.isCore ? " [コア]" : ""}`,
        value: role.id,
      })),
    });
    selectedRoleId = selected;
  }

  // fork で親の持ち物の登録は消さない(CLAUDE.md CORE_FILES): ロールの hasProfile を false にするだけ
  const registration = findProfileRegistration(selectedRoleId);
  const deleteEntity = !(registration && parentOwns(path.join(registration.dir, "entity.json")));
  if (interactive) {
    const { confirm } = await prompt({
      type: "confirm",
      name: "confirm",
      message: `プロフィール "${selectedRoleId}" を削除します（${deleteEntity ? "登録のフォルダとサービスの土台を消す" : "親の持ち物の登録は残し hasProfile を false に"}）。よろしいですか？`,
      default: false,
    });
    if (!confirm) {
      console.log("\nキャンセルしました。");
      return;
    }
  } else if (options.confirm !== selectedRoleId) {
    failUsage(
      `${options.confirm === undefined ? "削除するには --confirm でロール ID を渡してください" : `--confirm "${options.confirm}" がロール ID と一致しません`}` +
        `（消すもの: ${deleteEntity ? `プロフィールの登録 entities/${selectedRoleId}Profile/ とサービスの土台` : "なし(親の持ち物の登録は残し hasProfile を false に)"}）。実行: pnpm generate role -- --delete-profile ${selectedRoleId} --confirm ${selectedRoleId}`,
      USAGE,
    );
    return;
  }

  console.log("");
  cleanupProfile(selectedRoleId, { deleteEntity });
  if (!deleteEntity) console.log(`  - entities/${selectedRoleId}Profile/ は親の持ち物なので残しました（hasProfile: false）`);

  console.log("\n削除完了しました。\n");

  return selectedRoleId;
}

// 直接実行された場合
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { positional, interactive, values } = parseRoleOpsArgs(process.argv.slice(2), { values: ["confirm"] });
    deleteProfile(positional, { interactive, confirm: values.confirm }).catch((err) => {
      console.error("エラー:", err.message);
      process.exit(1);
    });
  } catch (err) {
    failUsage(err.message, USAGE);
  }
}
