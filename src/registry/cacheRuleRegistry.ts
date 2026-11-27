// 生成物・編集不可: pnpm generate cache が 全部の cache の宣言(登録の entity.json / entity.override.ts の "cache"、domain.json の "cache.reads")から生成する
// src/registry/cacheRuleRegistry.ts
//
// 共有の読みの決まりの表(型と意味: src/lib/cacheTags/types.ts)。registrations = 登録の標準の読み(get・list・search・count)、
// reads = ドメインの手書きの読み(cached.define)、invalidated = 書き込みでキャッシュタグを投げる登録。
// tags は登録の名前だけ(行 "<登録>:<id>"・全部の行 "<登録>:*" の段は src/lib/cacheTags が組む、D155)

import type { CacheRuleTable } from "@/lib/cacheTags";

export const cacheRuleRegistry: CacheRuleTable = {
  registrations: {},
  reads: {},
  invalidated: [],
};
