// src/lib/cacheTags/index.ts — キャッシュタグの名前の形と決まりの表の型(client でも server でも)。集める・捨てるは ./server

export { cacheRowsTagOf, cacheTagOf } from "./tag";
export type { CacheTagsConfig, CacheTagsOverride } from "./config";
export type { CacheRule, CacheRuleKind, CacheRuleLife, CacheRuleTable } from "./types";
