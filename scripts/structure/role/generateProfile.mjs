#!/usr/bin/env node
// scripts/structure/role/generateProfile.mjs
// プロフィールの登録(entities/<roleId>Profile/entity.json、D376)の生成だけを行う: 表の一式とサービスの土台はドメインの生成器
// (userProfile の全登録を pnpm generate domain と同じ道で)、プロフィールの一覧はロールの生成器
// 使い方: pnpm generate role -- --profile <roleId> | --all（プロフィールのある全ロール）。既定は対話なし、-i のときだけロールを選ぶ。
// プロフィールの登録が見つからなければ終了コード 1

import path, { dirname } from "path";
import { fileURLToPath } from "url";
import inquirer from "inquirer";
import generate from "./generate.mjs";
import { failUsage, parseRoleOpsArgs } from "./cliArgs.mjs";
import { runGenerateAll } from "../domain/pipeline/generateAll.mjs";
import { createWorkspace } from "../domain/domain/workspace.mjs";
import { PROFILE_DOMAIN } from "../../../src/lib/domain/node.mjs";
import { rolesWithProfile } from "./profileRegistrations.mjs";
import { findRoleFile } from "./rolePaths.mjs";

const USAGE = "pnpm generate role -- --profile <roleId> | --all [-i]";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../../..");

const prompt = inquirer.createPromptModule();

/** userProfile の登録の表の一式とサービスの土台を書く(ドメインの生成器。登録表・地区の地図も作り直す) */
const generateProfileTables = () => runGenerateAll(createWorkspace(ROOT_DIR), [PROFILE_DOMAIN], null, null);

/**
 * メイン処理
 */
export default async function generateProfile(roleIdArg, options = {}) {
  const { interactive = false, all = false } = options;
  console.log("\n=== プロフィール生成 ===\n");

  // プロフィール設定があるロールを取得
  const roles = rolesWithProfile(findRoleFile);

  if (roles.length === 0) {
    console.log("プロフィールの登録が見つかりません。先に src/domains/core/userProfile/entities/<roleId>Profile/entity.json(鍵 profile)を書き、role.json の hasProfile を true にしてください。");
    process.exitCode = 1;
    return;
  }

  if (all) {
    generateProfileTables();
    for (const role of roles) await generate(role.id, { profileOnly: true });
    console.log(`\n=== プロフィールのある全 ${roles.length} ロールを生成しました ===\n次: pnpm db:push（表が変わったとき）\n`);
    return roles.map((role) => role.id);
  }

  let selectedRoleId = roleIdArg;

  // 引数がない場合は選択（-i のときだけ）
  if (!selectedRoleId && !interactive) {
    failUsage("ロール ID か --all を指定してください（選んで生成するなら -i）", USAGE);
    return;
  }
  if (!selectedRoleId) {
    const { selected } = await prompt({
      type: "list",
      name: "selected",
      message: "生成するプロフィールを選択:",
      choices: roles.map((role) => ({
        name: `${role.label} (${role.id}) [${role.fieldCount}フィールド]${role.isCore ? " [コア]" : ""}`,
        value: role.id,
      })),
    });
    selectedRoleId = selected;
  } else {
    // 引数で指定された場合、存在確認
    const exists = roles.find((r) => r.id === selectedRoleId);
    if (!exists) {
      console.log(`エラー: プロフィールの登録 entities/${selectedRoleId}Profile/entity.json が見つかりません。`);
      process.exitCode = 1;
      return;
    }
  }

  // プロフィールのみ生成(表の一式 → 一覧)
  generateProfileTables();
  await generate(selectedRoleId, { profileOnly: true });

  console.log("\n=== 次のステップ ===\n");
  console.log("データベースに反映:");
  console.log("  pnpm db:push\n");

  return selectedRoleId;
}

// 直接実行された場合
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { positional, interactive, flags } = parseRoleOpsArgs(process.argv.slice(2), { flags: ["all"] });
    if (positional && flags.has("all")) throw new Error("<roleId> と --all は同時に指定できません");
    generateProfile(positional, { interactive, all: flags.has("all") }).catch((err) => {
      console.error("エラー:", err.message);
      process.exit(1);
    });
  } catch (err) {
    failUsage(err.message, USAGE);
  }
}
