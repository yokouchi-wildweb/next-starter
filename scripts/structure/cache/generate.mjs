// scripts/structure/cache/generate.mjs — 段階の入口(pnpm generate cache): 全部の cache の宣言から共有の読みの決まりの表 src/registry/cacheRuleRegistry.ts を作り直す
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { generateCacheRules } from "./lib.mjs";

const result = generateCacheRules(join(dirname(fileURLToPath(import.meta.url)), "../../.."));
for (const line of result.lines) (result.ok ? console.log : console.error)(line);
process.exit(result.ok ? 0 : 1);
