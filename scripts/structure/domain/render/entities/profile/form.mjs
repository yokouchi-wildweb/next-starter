// scripts/structure/domain/render/entities/profile/form.mjs
// プロフィールの登録(D376)の entities/<ロール ID>Profile/form.ts の本文

import { toPascalCase } from "../../../../../../src/lib/stringCase/index.mjs";
import { profileFileHeader } from "./header.mjs";

/**
 * entities/<ロール ID>Profile/form.ts を生成
 */
export function renderProfileForm(roleConfig, profileConfig) {
  const roleId = roleConfig.id;
  const rolePascal = toPascalCase(roleId);

  const content = `${profileFileHeader(roleId, "form")}
// ${roleConfig.label}プロフィールのフォーム型定義
//
// 元情報: src/domains/core/userProfile/entities/${roleId}Profile/entity.json

import { z } from "zod";
import { ${rolePascal}ProfileSchema } from "./schema";

/**
 * ${roleConfig.label}プロフィールのフォーム追加フィールド
 */
export type ${rolePascal}ProfileAdditional = {
  // foo: string; // フォームに追加する項目
};

/**
 * ${roleConfig.label}プロフィールのフォームフィールド型
 */
export type ${rolePascal}ProfileFields = z.infer<typeof ${rolePascal}ProfileSchema> & ${rolePascal}ProfileAdditional;
`;

  return content;
}
