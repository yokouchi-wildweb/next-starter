// src/lib/cacheTags/server.ts — 共有の読みの芯(defineCachedRead、"use cache: remote" はこの lib の中だけ)と、キャッシュタグを集める範囲と捨てる処理
// (node の AsyncLocalStorage・next/cache)。server だけが読む。入口(route factory など)が runWithCacheTags で包み、書き込みの側が markCacheTags で積む。

export { cacheRowsTagOf, cacheTagOf } from "./tag";
export { defineCachedRead, noteCachedReadTouch, type CachedReadOptions, type CachedReadRule } from "./cachedRead";
export { CacheArgError, cacheKeyOf, type CacheArg } from "./cacheKey";
export { cacheTagsConfig } from "./config";
export { cacheRulesNow, provideCacheRules } from "./rules";
export { markTablesWritten, registrationOfTable, runCrudWrite } from "./tables";
export {
  markCacheTags,
  runWithCacheTags,
  type RevalidateTag,
  type RunWithCacheTagsDeps,
} from "./context";
