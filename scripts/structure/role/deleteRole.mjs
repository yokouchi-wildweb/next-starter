#!/usr/bin/env node
// scripts/structure/role/deleteRole.mjs
// 使い方: pnpm generate role -- --delete <roleId> --confirm <roleId> [--remove-json] [-i]
// 既定は対話なし: --confirm に同じ ID を渡したときだけ消す。ロールの一覧から外す。設定の JSON は既定で残す（--remove-json で消す。
// そのときプロフィールの登録 entities/<roleId>Profile/(宣言と表の一式)とサービスの土台も消す、D376）。-i のときだけ今までの対話（選択・確認）
// ロール関連のレジストリエントリを削除するスクリプト

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import inquirer from "inquirer";
import { failUsage, parseRoleOpsArgs } from "./cliArgs.mjs";
import { cleanupRole } from "./generator/cleanupRole.mjs";
import { overrideFileName, removeOverride, writeRoleOverrideKey } from "./overrides.mjs";
import { findProfileRegistration } from "./profileRegistrations.mjs";
import { listRoleFiles, parentOwns, ROLES_DIR } from "./rolePaths.mjs";

const prompt = inquirer.createPromptModule();
const USAGE = "pnpm generate role -- --delete <roleId> --confirm <roleId> [--remove-json] [-i]";

/**
 * 既存のロール設定を取得
 */
function getExistingRoles() {
  return listRoleFiles()
    .map(({ dir, fileName, filePath, isCore }) => {
      const content = JSON.parse(fs.readFileSync(filePath, "utf-8"));

      // プロフィールの登録の存在確認
      const hasProfile = findProfileRegistration(content.id) !== null;

      return {
        id: content.id,
        label: content.label,
        hasProfile,
        isCore,
        dir,
        filePath,
        fileName,
      };
    });
}

/**
 * メイン処理
 */
export default async function deleteRole(roleIdArg, options = {}) {
  const { interactive = false } = options;
  console.log("\n=== ロール削除 ===\n");

  // 既存ロールを取得
  const roles = getExistingRoles();

  if (roles.length === 0) {
    console.log("ロール設定が見つかりません。");
    process.exitCode = 1;
    return;
  }

  let selectedRoleId = roleIdArg;
  let selectedRole;

  // 引数がない場合は選択（-i のときだけ）
  if (!selectedRoleId && !interactive) {
    failUsage("ロール ID を指定してください（選んで消すなら -i）", USAGE);
    return;
  }
  if (!selectedRoleId) {
    const { selected } = await prompt({
      type: "list",
      name: "selected",
      message: "削除するロールを選択:",
      choices: roles.map((role) => ({
        name: `${role.label} (${role.id})${role.hasProfile ? " [プロフィールあり]" : ""}${role.isCore ? " [コア]" : ""}`,
        value: role.id,
      })),
    });
    selectedRoleId = selected;
    selectedRole = roles.find((r) => r.id === selectedRoleId);
  } else {
    selectedRole = roles.find((r) => r.id === selectedRoleId);
    if (!selectedRole) {
      console.log(`エラー: ロール "${selectedRoleId}" が見つかりません。`);
      process.exitCode = 1;
      return;
    }
  }

  // core ロールは消せない
  if (selectedRole.isCore) {
    console.error(`エラー: core ロール「${selectedRoleId}」は削除できません。`);
    process.exitCode = 1;
    return;
  }

  let deleteJsonFiles = Boolean(options.removeJson);
  if (interactive) {
    // 削除オプションの確認
    ({ deleteJsonFiles } = await prompt({
      type: "confirm",
      name: "deleteJsonFiles",
      message: "設定ファイル（*.role.json とプロフィールの登録 entities/<roleId>Profile/）も削除しますか？",
      default: false,
    }));
    // 最終確認
    const { confirm } = await prompt({
      type: "confirm",
      name: "confirm",
      message: `ロール "${selectedRoleId}" を削除します。よろしいですか？`,
      default: false,
    });
    if (!confirm) {
      console.log("\nキャンセルしました。");
      return;
    }
  } else if (options.confirm !== selectedRoleId) {
    failUsage(
      `${options.confirm === undefined ? "削除するには --confirm でロール ID を渡してください" : `--confirm "${options.confirm}" がロール ID と一致しません`}` +
        `（消すもの: ロールの一覧の登録${deleteJsonFiles ? "・設定の JSON・プロフィールの登録" : ""}）。実行: pnpm generate role -- --delete ${selectedRoleId} --confirm ${selectedRoleId}`,
      USAGE,
    );
    return;
  }

  // プロフィールの登録(宣言ごと)は設定の JSON と一緒に消す。fork で親の持ち物の登録は消さない(CLAUDE.md CORE_FILES)
  const registration = findProfileRegistration(selectedRoleId);
  const deleteEntity = deleteJsonFiles && !(registration && parentOwns(path.join(registration.dir, "entity.json")));

  // クリーンアップ実行
  console.log("");
  // JSON ごと消すときは hasProfile を書き戻す先が無い（上書きが hasProfile を決めていても止めない）
  cleanupRole(selectedRoleId, { includeProfile: true, deleteEntity, updateHasProfile: !deleteJsonFiles });

  // JSON ファイルの削除（隣の上書きも一緒に）。fork で親の持ち物の JSON は消さない(CLAUDE.md CORE_FILES):
  // ロールは上書きで enabled: false、プロフィールは消さずに 1 行で知らせる
  if (deleteJsonFiles) {
    // ロール設定ファイル
    if (parentOwns(selectedRole.filePath)) {
      const written = writeRoleOverrideKey(selectedRole, "enabled", false);
      console.log(`  ✓ ${selectedRole.fileName} は親の持ち物なので消さず、${written} で enabled: false に`);
    } else {
      if (fs.existsSync(selectedRole.filePath)) {
        fs.unlinkSync(selectedRole.filePath);
        console.log(`  ✓ ${selectedRole.fileName} を削除`);
      }
      if (removeOverride(ROLES_DIR, selectedRole.fileName)) console.log(`  ✓ ${overrideFileName(selectedRole.fileName)} を削除`);
    }

    if (registration && !deleteEntity) console.log(`  - entities/${selectedRoleId}Profile/ は親の持ち物なので残しました（ロールが無効なので使われません）`);
  }

  console.log("\n削除完了しました。\n");

  return selectedRoleId;
}

// 直接実行された場合
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { positional, interactive, values, flags } = parseRoleOpsArgs(process.argv.slice(2), { values: ["confirm"], flags: ["remove-json"] });
    deleteRole(positional, { interactive, confirm: values.confirm, removeJson: flags.has("remove-json") }).catch((err) => {
      console.error("エラー:", err.message);
      process.exit(1);
    });
  } catch (err) {
    failUsage(err.message, USAGE);
  }
}
