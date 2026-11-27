// src/lib/cacheTags/rules.ts — 共有の読みの決まりの表(生成物 src/registry/cacheRuleRegistry.ts)の置き場(server だけ、入口 ./server)。
// lib は登録表を import しないので、生成の結び目 src/wiring/cacheRules.ts が provideCacheRules で 1 回渡す。読みの口(lib/crud の cached)と
// 入口の消し(./context.ts)は呼ばれた時にここを引く(読み込みの順で壊れない)。

import type { CacheRuleTable } from "./types";

/** 置き場(globalThis: 同じ process で lib の module が 2 つ読まれても 1 つ) */
const TABLE_KEY = Symbol.for("next-starter.cacheTags.rules");
type Holder = { [TABLE_KEY]?: CacheRuleTable };

/** 宣言の表を渡す(結び目が 1 回。渡し直すと置き換える) */
export function provideCacheRules(table: CacheRuleTable): void {
  (globalThis as Holder)[TABLE_KEY] = table;
}

/** 今の表(まだ渡っていなければ undefined) */
export function cacheRulesNow(): CacheRuleTable | undefined {
  return (globalThis as Holder)[TABLE_KEY];
}
