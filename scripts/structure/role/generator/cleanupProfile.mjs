// scripts/structure/role/generator/cleanupProfile.mjs
// プロフィールの登録(D376、宣言と表の一式・サービスの土台)を消し、一覧を作り直す

import fs from "fs";
import path, { dirname } from "path";
import { fileURLToPath } from "url";
import { overrideFileName, readRoleOverride, requireOverride, writeRoleOverrideKey } from "../overrides.mjs";
import { findProfileRegistration } from "../profileRegistrations.mjs";
import { findRoleFile, parentOwns } from "../rolePaths.mjs";
import { writeProfileLists } from "./writeLists.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../../../..");

/**
 * プロフィールの登録を消す: 登録のフォルダ entities/<ロール ID>Profile/(宣言 entity.json と表の一式)とサービスの土台 services/server/<登録名>Base.ts。
 * 消すのはロール・プロフィールを消す命令だけ(pnpm generate role の作り直しは宣言を消さない)
 */
function cleanupGeneratedFolder(roleId) {
  const found = findProfileRegistration(roleId);
  if (!found) return false;
  fs.rmSync(found.dir, { recursive: true });
  const base = path.join(ROOT_DIR, "src/domains/core/userProfile/services/server", `${found.registration}Base.ts`);
  if (fs.existsSync(base)) fs.rmSync(base);
  return true;
}

/**
 * 自分の JSON に書くロールで、上書きが hasProfile を決めていれば JSON を書いても効かないので、何も消す前に止める
 * (fork で親の持ち物の追加ロールは上書きに書くので止めない。core ロールは今どおり止める)
 */
export function assertHasProfileNotOverridden(roleId) {
  const file = findRoleFile(roleId);
  if (file && (file.isCore || !parentOwns(file.filePath)) && requireOverride(readRoleOverride(file)).hasProfile !== undefined) {
    throw new Error(`ロール「${roleId}」の hasProfile は ${overrideFileName(file.fileName)} が決めています。そのファイルを直してから実行してください。`);
  }
}

/**
 * ロールの hasProfile を false に更新。持ち主で書く所を決める: 自分の JSON はそのまま、fork で親の持ち物は隣の上書き
 * (CLAUDE.md ROLES・CORE_FILES)。core ロールは今どおり書かない(hasProfile は上書きで決まる)
 */
function updateRoleHasProfile(roleId) {
  const file = findRoleFile(roleId);
  if (!file || file.isCore) return false;
  if (parentOwns(file.filePath)) {
    const override = requireOverride(readRoleOverride(file));
    const current = override.hasProfile ?? JSON.parse(fs.readFileSync(file.filePath, "utf-8")).hasProfile;
    if (current === false) return false;
    writeRoleOverrideKey(file, "hasProfile", false);
    return true;
  }
  const targetPath = file.filePath;

  const config = JSON.parse(fs.readFileSync(targetPath, "utf-8"));
  if (config.hasProfile === false) return false;

  config.hasProfile = false;
  fs.writeFileSync(targetPath, JSON.stringify(config, null, 2) + "\n");
  return true;
}

/**
 * プロフィール関連のレジストリエントリをクリーンアップ
 * @param {string} roleId - ロールID
 * @param {Object} options - オプション
 * @param {boolean} options.deleteEntity - プロフィールの登録(宣言ごと)も削除するか（デフォルト: true）
 * @param {boolean} options.updateHasProfile - hasProfile を false に更新するか（デフォルト: true）
 * @param {boolean} options.silent - ログ出力を抑制するか（デフォルト: false）
 */
export function cleanupProfile(roleId, options = {}) {
  const { deleteEntity = true, updateHasProfile = true, silent = false } = options;

  const log = silent ? () => {} : console.log;

  if (updateHasProfile) assertHasProfileNotOverridden(roleId);

  log(`プロフィール "${roleId}" のクリーンアップ中...`);

  const results = {
    generatedFolder: deleteEntity ? cleanupGeneratedFolder(roleId) : false,
    roleHasProfile: updateHasProfile ? updateRoleHasProfile(roleId) : false,
  };

  // 一覧はプロフィールの登録から作り直す
  writeProfileLists();

  if (!silent) {
    if (results.generatedFolder) log("  ✓ プロフィールの登録(entities/<ロール ID>Profile/ とサービスの土台)を削除");
    if (results.roleHasProfile) log("  ✓ ロール設定の hasProfile を false に更新");

    const anyModified = Object.values(results).some(Boolean);
    if (!anyModified) {
      log("  （削除対象のエントリはありませんでした）");
    }
  }

  return results;
}
