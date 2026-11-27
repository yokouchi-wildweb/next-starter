// 検査: 共有の読みの宣言 cache の形(登録の entity.json / entity.override.ts の cache と、domain.json の cache.reads)。
// 書き間違いは「消えないキャッシュ」「寿命の無いキャッシュ」として黙って出るので、生成の前に止める。
// 規則の正: src/domains/README.md「cache(共有の読みのキャッシュの宣言)」、語彙と広げ方: spec/cache.mjs

import {
  CACHE_KINDS,
  CACHE_LIFE_KEYS,
  CACHE_LIFE_PRESETS,
  CACHE_MAX_TAGS_PER_READ,
  DOMAIN_CACHE_KEYS,
  DOMAIN_READ_KEYS,
  OLD_CACHE_KEYS,
  REGISTRATION_CACHE_KEYS,
  cacheLifeExpire,
  expandReadsFrom,
  ruleOfDomainRead,
  ruleOfRegistration,
  tagCountOf,
} from "../spec/cache.mjs";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const IDENTIFIER = /^[a-z][A-Za-z0-9]*$/;

/** 知らない鍵(前の形の鍵は直し方を添える) */
function keyIssues(where, value, allowed) {
  return Object.keys(value)
    .filter((key) => !allowed.has(key))
    .map((key) => (Object.hasOwn(OLD_CACHE_KEYS, key) ? `${where}: 鍵 ${key} は使えない: ${OLD_CACHE_KEYS[key]}` : `${where}: 知らない鍵 ${key}(書けるのは ${[...allowed].join(" / ")})`));
}

function lifeIssues(where, life, maxLifeSeconds) {
  if (life === undefined) return [`${where}.life を書いてください(寿命は必ず有限: ${Object.keys(CACHE_LIFE_PRESETS).join(" / ")} か { stale?, revalidate?, expire }(秒))`];
  if (typeof life === "string") {
    if (life === "default") return [`${where}.life に "default" は書けません(expire が無く寿命が無限になる)`];
    if (life === "seconds") return [`${where}.life に "seconds" は書けません(revalidate 1 秒で、読むたびに作り直すのと同じ。短い寿命は { revalidate, expire } の秒か "minutes")`];
    if (!Object.hasOwn(CACHE_LIFE_PRESETS, life)) return [`${where}.life の ${JSON.stringify(life)} は preset にありません(${Object.keys(CACHE_LIFE_PRESETS).join(" / ")})`];
  } else if (isObject(life)) {
    const issues = Object.keys(life).filter((key) => !CACHE_LIFE_KEYS.has(key)).map((key) => `${where}.life: 知らない鍵 ${key}(書けるのは ${[...CACHE_LIFE_KEYS].join(" / ")})`);
    for (const key of CACHE_LIFE_KEYS) {
      if (life[key] !== undefined && !(Number.isInteger(life[key]) && life[key] > 0)) issues.push(`${where}.life.${key} は正の整数(秒)にしてください(今: ${JSON.stringify(life[key])})`);
    }
    if (life.expire === undefined) issues.push(`${where}.life.expire を書いてください(寿命は必ず有限)`);
    const order = ["stale", "revalidate", "expire"].filter((key) => Number.isInteger(life[key]));
    for (let i = 1; i < order.length; i += 1) {
      if (life[order[i - 1]] > life[order[i]]) issues.push(`${where}.life は stale ≤ revalidate ≤ expire にしてください(${order[i - 1]} ${life[order[i - 1]]} > ${order[i]} ${life[order[i]]})`);
    }
    if (issues.length > 0) return issues;
  } else {
    return [`${where}.life は preset 名か { stale?, revalidate?, expire } で書いてください`];
  }
  const expire = cacheLifeExpire(life);
  if (expire > maxLifeSeconds) return [`${where}.life の寿命 ${expire} 秒は上限 ${maxLifeSeconds} 秒を超えます(上限は src/config/lib/cacheTags.config.ts の maxLifeSeconds、既定 1 日)`];
  return [];
}

/**
 * readsFrom の形と名前(ドメイン名か登録名)。self = 書けない自分の登録名(登録の読み)。自分と同じ名前のドメインは書ける(兄弟の登録へ広がる)
 * @param {{ registrationsByDomain: Map<string, string[]>, registrationNames: Set<string> }} world
 */
function readsFromIssues(where, readsFrom, world, self) {
  if (readsFrom === undefined) return [];
  if (!Array.isArray(readsFrom)) return [`${where}.readsFrom はドメイン名か登録名の配列で書いてください`];
  const issues = [];
  const seen = new Set();
  for (const name of readsFrom) {
    if (typeof name !== "string" || !name) {
      issues.push(`${where}.readsFrom の ${JSON.stringify(name)} はドメイン名か登録名にしてください`);
      continue;
    }
    if (seen.has(name)) issues.push(`${where}.readsFrom の ${name} が重なっています`);
    seen.add(name);
    if (self && name === self && !world.registrationsByDomain.has(name)) {
      issues.push(`${where}.readsFrom に自分(${name})は書けません(自分のキャッシュタグは必ず付く)`);
      continue;
    }
    const { registrations, unknown } = expandReadsFrom([name], world.registrationsByDomain, world.registrationNames);
    if (unknown.length > 0) issues.push(`${where}.readsFrom の ${name} はドメインにも登録にもありません`);
    else if (registrations.length === 0) issues.push(`${where}.readsFrom の ${name} は表の登録の無いドメインです(消すキャッシュタグが無い)`);
  }
  return issues;
}

/** 広げた後のキャッシュタグの数と 0(tagged だけ、D155) */
function tagIssues(where, rule) {
  if (rule.kind !== "tagged") return [];
  if (rule.tags.length === 0) return [`${where}: tagged なのに広げた後のキャッシュタグが 0(読む表の登録が無い。readsFrom を書くか kind を ttl に)`];
  const count = tagCountOf(rule.tags.length);
  if (count > CACHE_MAX_TAGS_PER_READ) return [`${where}: キャッシュタグが ${count} 個で上限 ${CACHE_MAX_TAGS_PER_READ} を超えます(readsFrom をドメインでなく登録で書くか、読みを分ける)`];
  return [];
}

/**
 * 登録の cache(entity.json / entity.override.ts)
 * @param {unknown} cache
 * @param {{ registration: string, config?: object, maxLifeSeconds: number, registrationsByDomain: Map<string, string[]>, registrationNames: Set<string> }} options
 * @returns {string[]}
 */
export function registrationCacheIssues(cache, { registration, config, maxLifeSeconds, registrationsByDomain, registrationNames }) {
  if (!isObject(cache)) return ["cache は { kind, life, readsFrom? } のオブジェクトで書いてください"];
  const issues = keyIssues("cache", cache, REGISTRATION_CACHE_KEYS);
  if (config && config.dbEngine !== "Neon") issues.push(`cache は Neon の登録だけで使えます(今: ${JSON.stringify(config.dbEngine)})`);
  if (!CACHE_KINDS.has(cache.kind)) issues.push(`cache.kind は ${[...CACHE_KINDS].join(" / ")} にしてください(今: ${JSON.stringify(cache.kind)})`);
  issues.push(...lifeIssues("cache", cache.life, maxLifeSeconds));
  issues.push(...readsFromIssues("cache", cache.readsFrom, { registrationsByDomain, registrationNames }, registration));
  if (issues.length === 0) issues.push(...tagIssues("cache", ruleOfRegistration(registration, cache, registrationsByDomain, registrationNames)));
  return issues;
}

/**
 * domain.json の cache(手書きの読み cache.reads だけ。ドメイン全体の既定は無い、D156)
 * @param {unknown} cache
 * @param {{ domain: string, maxLifeSeconds: number, registrationsByDomain: Map<string, string[]>, registrationNames: Set<string> }} options
 * @returns {string[]}
 */
export function domainCacheIssues(cache, { domain, maxLifeSeconds, registrationsByDomain, registrationNames }) {
  if (!isObject(cache)) return ["domain.json の cache は { reads: { <名>: { kind, life, readsFrom? } } } で書いてください"];
  const issues = keyIssues("cache", cache, DOMAIN_CACHE_KEYS);
  if (cache.reads === undefined) return issues;
  if (!isObject(cache.reads)) return [...issues, "cache.reads は { <名>: { kind, life, readsFrom? } } のオブジェクトで書いてください(配列の名前付きの読みは無くなった)"];
  const world = { registrationsByDomain, registrationNames };
  for (const [name, read] of Object.entries(cache.reads)) {
    const where = `cache.reads.${name}`;
    if (!IDENTIFIER.test(name)) issues.push(`${where}: 名前は小文字で始まる英数字にしてください(コードの cached.define の名前、表の鍵は "${domain}.<名>")`);
    if (!isObject(read)) {
      issues.push(`${where} は { kind, life, readsFrom? } で書いてください`);
      continue;
    }
    const before = issues.length;
    issues.push(...keyIssues(where, read, DOMAIN_READ_KEYS));
    if (!CACHE_KINDS.has(read.kind)) issues.push(`${where}.kind は ${[...CACHE_KINDS].join(" / ")} にしてください(ドメインの既定は無いので読みごとに書く。今: ${JSON.stringify(read.kind)})`);
    issues.push(...lifeIssues(where, read.life, maxLifeSeconds));
    issues.push(...readsFromIssues(where, read.readsFrom, world, null));
    if (issues.length === before) issues.push(...tagIssues(where, ruleOfDomainRead(domain, read, registrationsByDomain, registrationNames)));
  }
  return issues;
}
