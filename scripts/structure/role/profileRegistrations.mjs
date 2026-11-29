// scripts/structure/role/profileRegistrations.mjs
// ロールごとのプロフィールの登録(D376)を読む: src/domains/core/userProfile/entities/<登録名>/entity.json のうち鍵 profile を持つ物。
// 表の一式とサービスの土台はドメインの生成器(pnpm generate domain)が書き、ロールの生成器はここからプロフィールの一覧 4 本だけを書く

import fs from "node:fs";
import path, { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { profileRoleOf } from "../../../src/lib/domain/node.mjs";
import { withProfileOverride } from "../domain/domain/declarationOf.mjs";

const ROOT_DIR = path.resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
/** プロフィールの登録の置き場(リポの根からの相対) */
export const PROFILE_ENTITIES_REL = "src/domains/core/userProfile/entities";

/**
 * プロフィールの登録の一覧(ロール ID の順)
 * @param {string} [rootDir]
 * @returns {{ roleId: string, registration: string, dir: string, config: object }[]} config = 宣言に上書きを重ねた物
 */
export function readProfileRegistrations(rootDir = ROOT_DIR) {
  const base = path.join(rootDir, PROFILE_ENTITIES_REL);
  if (!fs.existsSync(base)) return [];
  const rows = [];
  for (const registration of fs.readdirSync(base).sort()) {
    const file = path.join(base, registration, "entity.json");
    if (!fs.existsSync(file)) continue;
    const declared = JSON.parse(fs.readFileSync(file, "utf8"));
    const roleId = profileRoleOf(declared);
    if (roleId === null) continue;
    // 隣の上書き entity.override.ts(tags・searchFields・audit)を重ねる。読めない上書きはドメインの生成器が止める(ここでは例外)
    const overrideFile = path.join(base, registration, "entity.override.ts");
    const { config, problems } = withProfileOverride(declared, fs.existsSync(overrideFile) ? fs.readFileSync(overrideFile, "utf8") : null);
    if (problems.length > 0) throw new Error(problems.map((problem) => `[${registration}/entity.override.ts] ${problem}`).join("\n"));
    rows.push({ roleId, registration, dir: path.join(base, registration), config });
  }
  return rows.sort((a, b) => a.roleId.localeCompare(b.roleId));
}

/** ロール ID のプロフィールの登録(無ければ null) @param {string} roleId @param {string} [rootDir] */
export const findProfileRegistration = (roleId, rootDir = ROOT_DIR) => readProfileRegistrations(rootDir).find((row) => row.roleId === roleId) ?? null;

/**
 * プロフィールの登録のあるロールの選びの一覧(ロールの表示名・core か・項目の数)。選ぶ・消す命令の表示用
 * @param {(roleId: string) => { filePath: string, isCore: boolean } | null} findRoleFile rolePaths.mjs の findRoleFile
 */
export function rolesWithProfile(findRoleFile) {
  return readProfileRegistrations().map(({ roleId, config }) => {
    const roleFile = findRoleFile(roleId);
    const label = roleFile ? JSON.parse(fs.readFileSync(roleFile.filePath, "utf8")).label || roleId : roleId;
    return { id: roleId, label, isCore: roleFile?.isCore ?? false, fieldCount: config.fields?.length || 0 };
  });
}
