// 検査: 全部の cache の宣言(登録の entity.json の "cache" と fork の上書きの cache、domain.json の cache.reads、D353・D156。廃止した cache.json は止める)。
// pnpm check domain(check.mjs)と生成器 pnpm generate cache が回す。generate: false の登録にも掛ける(生成器は generate に関わらず宣言を読む)。
// ファイルは読まない(純粋な層): 宣言と世界の読みは domain/workspace.mjs の readCacheWorld・readDomainRows。

import { domainCacheIssues, registrationCacheIssues } from "./cache.mjs";

/**
 * @param {ReturnType<typeof import("../domain/workspace.mjs").readCacheWorld>} world 読んだ宣言・ドメイン → 登録名・寿命の上限
 * @returns {{ issues: string[], declared: string[] }} 問題(`[<登録名>] …`、ドメインの宣言と cache.json は `[<ドメイン>] …`)と宣言のある登録・ドメインの読み
 */
export function cacheDeclarationIssues({ declarations, registrationsByDomain, registrationNames, lifeCap }) {
  if (lifeCap.problem) return { issues: [lifeCap.problem], declared: [] };
  const { maxLifeSeconds } = lifeCap;
  const issues = [];
  const declared = [];
  for (const { row, registration, config, cache, problem } of declarations) {
    const label = registration ?? row.name;
    if (problem) {
      issues.push(`[${label}] ${problem}`);
      continue;
    }
    if (!cache) continue;
    const found = registration
      ? registrationCacheIssues(cache, { registration, config: config ?? undefined, maxLifeSeconds, registrationsByDomain, registrationNames })
      : domainCacheIssues(cache, { domain: row.name, maxLifeSeconds, registrationsByDomain, registrationNames });
    issues.push(...found.map((issue) => `[${label}] ${issue}`));
    if (registration) declared.push(registration);
    else declared.push(...Object.keys(cache.reads ?? {}).map((name) => `${row.name}.${name}`));
  }
  return { issues, declared };
}
