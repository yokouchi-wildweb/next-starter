// src/wiring/cacheRules.ts — 共有の読みの決まりの表(生成物 src/registry/cacheRuleRegistry.ts)を lib/crud に渡す結び目(D126 (3))。
// lib は登録表を import しないので、ここが provideCacheRules で 1 回渡し、crud の cached は呼ばれた時に表を引く。
// 読む入口(process ごとに 1 回): src/instrumentation.ts(Next のサーバー)・scripts/runner/task・scripts/runner/seed(import() で)。
// 表がまだ渡っていない読みは直に読む(開発の時だけ知らせ 1 行)

import { provideCacheRules } from "@/lib/crud/server";
import { cacheRuleRegistry } from "@/registry/cacheRuleRegistry";

provideCacheRules(cacheRuleRegistry);
