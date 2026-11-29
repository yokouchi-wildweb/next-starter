// ロール定義（src/domains/core/user/coreRoles/・roles/ の *.role.json）の読み出し。ファイル用途のアップロード権限の判定と、プロフィールの登録(D376)の表示名・検査に使う

/**
 * ロール ID → カテゴリ（"admin" | "user"）。読めないロール定義は pnpm generate role 側で検出されるので無視する
 * @param {import("./workspace.mjs").Workspace} workspace
 * @returns {Map<string, string>}
 */
export function loadRoleCategories(workspace) {
  const categories = new Map();
  for (const dir of [workspace.coreRolesDir, workspace.rolesDir]) {
    for (const name of workspace.listDir(dir)) {
      if (!name.endsWith(".role.json")) continue;
      try {
        const json = JSON.parse(workspace.readText(`${dir}/${name}`));
        if (json.id) categories.set(json.id, json.category ?? "user");
      } catch {
        // 読めないロール定義は pnpm generate role 側で検出される
      }
    }
  }
  return categories;
}

/**
 * ロール ID → ロール定義(id・label・hasProfile・category。上書きは重ねない: 表示名は生成物の注記だけに使う)。読めないロール定義は飛ばす
 * @param {import("./workspace.mjs").Workspace} workspace
 * @returns {Map<string, { id: string, label?: string, hasProfile?: boolean, category?: string }>}
 */
export function loadRoleConfigs(workspace) {
  const roles = new Map();
  for (const dir of [workspace.coreRolesDir, workspace.rolesDir]) {
    for (const name of workspace.listDir(dir)) {
      if (!name.endsWith(".role.json")) continue;
      try {
        const json = JSON.parse(workspace.readText(`${dir}/${name}`));
        if (json.id) roles.set(json.id, json);
      } catch {
        // 読めないロール定義は pnpm generate role 側で検出される
      }
    }
  }
  return roles;
}
