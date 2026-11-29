// src/domains/core/userProfile/types/profileConfig.ts
// プロフィール設定の型(ロール 1 つ分)。宣言は登録 entities/<ロール ID>Profile/entity.json(鍵 profile、D376)で、
// pnpm generate role がその写しを ../extensions/profileConfigs.ts に書く(client も読むので宣言そのものは import しない)

import type { AuditConfig } from "@/lib/crud/server";
import type { DomainConfigRelation } from "@/lib/domain";
import type { ProfileFieldConfig } from "./field";

/**
 * プロフィールリレーション設定 = entity.json の関連(DomainConfigRelation)。
 * プロフィールが持てる関連は belongsTo と belongsToMany だけ
 */
export type ProfileRelationConfig = Omit<DomainConfigRelation, "relationType"> & {
  relationType: "belongsTo" | "belongsToMany";
};

/**
 * プロフィール設定の型
 */
export type ProfileConfig = {
  roleId: string;
  fields: ProfileFieldConfig[];
  tags?: Record<string, string[]>;
  /** keyword検索対象のカラム名（camelCase） */
  searchFields?: string[];
  /** リレーション設定（entity.json の relations と同じフォーマット） */
  relations?: ProfileRelationConfig[];
  /** 監査ログの設定（createCrudService の audit のうち JSON で書ける部分。recorder は生成器がサービスの土台に渡す） */
  audit?: Partial<Omit<AuditConfig, "recorder">>;
};
