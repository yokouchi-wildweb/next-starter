// 生成物・編集不可: pnpm generate cache が src/registry/cacheRuleRegistry.ts を lib/cacheTags に渡す結び目として生成する
// src/wiring/cacheRules.ts
//
// 共有の読みの決まりの表を provideCacheRules で 1 回渡す(lib は登録表を import しない、D126 (3))。crud の cached と入口の消しは呼ばれた時に
// 表を引く(渡っていなければ読みは直に、消しは積んだ物を全部)。読み込むだけで渡す。読む入口(どれも process の中で読みより先に評価される):
// - src/instrumentation.ts(サーバーの起動)・src/wiring/AppProviders.tsx(root の枠 = 全部の画面、build の先描きも)・
//   src/wiring/apiRoute.ts(API の route)・src/wiring/cronRoute.ts(cron の route)・scripts/runner/task・seed(import())
// build の worker では instrumentation の register が走らないので、画面と route の結び目からも読む(注文 96 の写しで確かめた)

import { provideCacheRules } from "@/lib/cacheTags/server";
import { cacheRuleRegistry } from "@/registry/cacheRuleRegistry";

provideCacheRules(cacheRuleRegistry);
