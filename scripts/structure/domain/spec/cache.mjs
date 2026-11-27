// 共有の読みの宣言 cache の語彙・上限・広げ方(D126・D155・D156)。置き場は読みの持ち主の宣言:
// - 登録の標準の読み(get・list・search・count)= entities/<登録名>/entity.json の "cache" { kind, life, readsFrom? }(fork は entity.override.ts の cache で差し替える)
// - ドメインの手書きの読み(cached.define)= domain.json の "cache": { reads: { <名>: { kind, life, readsFrom? } } }(ドメインの既定は無い = 読みごとに kind・life)
// 規則の正: src/domains/README.md「cache(共有の読みのキャッシュの宣言)」。検査は checks/cache.mjs、表の型は src/lib/cacheTags/types.ts。
// 生成器(scripts/structure/cache)は ruleOfRegistration・ruleOfDomainRead の形を表に書く。

import ts from "typescript";

import { CACHE_MAX_LIFE_SECONDS_DEFAULT, CACHE_MAX_TAGS_PER_READ } from "../../../../src/lib/cacheTags/limits.mjs";
import { literalOf } from "../../../../src/lib/districtMap/index.mjs";
import { COMMENT_KEY } from "./domainJson.mjs";

export { CACHE_MAX_LIFE_SECONDS_DEFAULT, CACHE_MAX_TAGS_PER_READ };

/** 廃止した置き場(ドメインのフォルダの直下の cache.json、D353)。あれば検査が止めて移し先を言う */
export const ABOLISHED_CACHE_FILE = "cache.json";

/** 登録の entity.json の cache の鍵 */
export const REGISTRATION_CACHE_KEYS = new Set(["kind", "life", "readsFrom", COMMENT_KEY]);
/** domain.json の cache の鍵(手書きの読みだけ。ドメイン全体の既定は作らない、D156) */
export const DOMAIN_CACHE_KEYS = new Set(["reads", COMMENT_KEY]);
/** domain.json の cache.reads.<名> の鍵 */
export const DOMAIN_READ_KEYS = new Set(["kind", "life", "readsFrom", COMMENT_KEY]);
export const CACHE_LIFE_KEYS = new Set(["stale", "revalidate", "expire"]);

/** 前の形の鍵 → 直し方(D126・D155・D156。古い鍵は黙って捨てず止める) */
export const OLD_CACHE_KEYS = {
  mode: "kind に名前が替わった(tagged / ttl)",
  readsDomains: "readsFrom に名前が替わった(ドメイン名か登録名)",
  get: "標準の読み(get・list・search・count)は宣言 1 つで全部に当たる(キャッシュするかは呼ぶ所が cached を選ぶ)",
  list: "標準の読み(get・list・search・count)は宣言 1 つで全部に当たる(上限 limit は呼ぶ所が渡す)",
  reads: "手書きの読みは domain.json の cache.reads に書き、コードは cached.define で包む(条件を宣言に固めた名前付きの読みは無くなった)",
};

/** tagged = 書き込みでキャッシュタグを消す / ttl = 書き込みで消さず寿命で切れる */
export const CACHE_KINDS = new Set(["tagged", "ttl"]);

/**
 * cacheLife の preset の expire(秒)。正は node_modules/next/dist/docs/01-app/03-api-reference/04-functions/cacheLife.md の表。
 * "default" は expire が無い(寿命が無限)ので書けない。上限を超える preset は寿命の上限の検査が止める
 */
export const CACHE_LIFE_PRESETS = {
  seconds: 60,
  minutes: 60 * 60,
  hours: 24 * 60 * 60,
  days: 7 * 24 * 60 * 60,
  weeks: 30 * 24 * 60 * 60,
  max: 365 * 24 * 60 * 60,
};

/** 寿命の上限の上書き(fork の設定の値のファイル。生成器は構文木で読む) */
export const CACHE_CONFIG_VALUES = "src/config/lib/cacheTags.config.ts";

/** 寿命の宣言 → expire(秒)。読めない形は null */
export function cacheLifeExpire(life) {
  if (typeof life === "string") return Object.hasOwn(CACHE_LIFE_PRESETS, life) ? CACHE_LIFE_PRESETS[life] : null;
  if (life && typeof life === "object" && !Array.isArray(life) && Number.isInteger(life.expire)) return life.expire;
  return null;
}

/**
 * 設定の値のファイル(cacheTags.config.ts)の default export から maxLifeSeconds を読む(書いていなければ既定 1 日)
 * @param {string | null} text ファイルの中身(無ければ null)
 * @returns {{ maxLifeSeconds: number, problem?: undefined } | { problem: string, maxLifeSeconds?: undefined }}
 */
export function parseCacheLifeCap(text) {
  const fallback = { maxLifeSeconds: CACHE_MAX_LIFE_SECONDS_DEFAULT };
  if (text === null) return fallback;
  const source = ts.createSourceFile(CACHE_CONFIG_VALUES, text, ts.ScriptTarget.Latest, true);
  const exported = source.statements.find(ts.isExportAssignment);
  if (!exported) return fallback;
  let node = exported.expression;
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
  if (!ts.isObjectLiteralExpression(node)) return { problem: `${CACHE_CONFIG_VALUES}: default export が object のリテラルでない` };
  const property = node.properties.find((p) => ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === "maxLifeSeconds");
  if (!property) return fallback;
  const read = literalOf(/** @type {ts.PropertyAssignment} */ (property).initializer);
  if (read.problem !== undefined) return { problem: `${CACHE_CONFIG_VALUES} の maxLifeSeconds: ${read.problem}` };
  if (!Number.isInteger(read.value) || read.value <= 0) return { problem: `${CACHE_CONFIG_VALUES} の maxLifeSeconds は正の整数(秒)のリテラルで書く(今: ${JSON.stringify(read.value)})` };
  return { maxLifeSeconds: read.value };
}

/**
 * readsFrom の名前を登録の名前に広げる(D155): ドメイン名 = そのドメインの全部の登録、登録名 = その登録。
 * ドメイン名と登録名が同じ名前(表 1 つのドメイン・主の登録)はドメインとして読む
 * @param {string[]} names
 * @param {Map<string, string[]>} registrationsByDomain ドメイン名 → 登録名の並び
 * @param {Set<string>} registrationNames 全部の登録名
 * @returns {{ registrations: string[], unknown: string[] }} registrations は名前順・重なり無し
 */
export function expandReadsFrom(names, registrationsByDomain, registrationNames) {
  const found = new Set();
  const unknown = [];
  for (const name of names) {
    if (registrationsByDomain.has(name)) for (const registration of registrationsByDomain.get(name)) found.add(registration);
    else if (registrationNames.has(name)) found.add(name);
    else unknown.push(name);
  }
  return { registrations: [...found].sort(), unknown };
}

/**
 * 1 つの読みが付けるキャッシュタグの数(D155 の 2 段): 読む登録ごとに 1 つ "<登録>"、get は自分の分が行 "<登録>:<id>" と行の全部 "<登録>:*" の 2 つ
 * @param {number} registrations 読む登録の数(自分を含む)
 */
export const tagCountOf = (registrations) => registrations + 1;

/**
 * 登録の標準の読みの決まり(検査を通った宣言を渡す)。tags = 自分 + readsFrom を広げた物(自分が先頭)、ttl は空
 * @param {string} registration
 * @param {{ kind: string, life: unknown, readsFrom?: string[] }} cache
 * @param {Map<string, string[]>} registrationsByDomain
 * @param {Set<string>} registrationNames
 */
export function ruleOfRegistration(registration, cache, registrationsByDomain, registrationNames) {
  const others = expandReadsFrom(cache.readsFrom ?? [], registrationsByDomain, registrationNames).registrations.filter((name) => name !== registration);
  return { kind: cache.kind, life: cache.life, tags: cache.kind === "tagged" ? [registration, ...others] : [] };
}

/**
 * ドメインの手書きの読みの決まり。tags = 自分のドメインの全部の登録 + readsFrom を広げた物(名前順)、ttl は空
 * @param {string} domain
 * @param {{ kind: string, life: unknown, readsFrom?: string[] }} read
 * @param {Map<string, string[]>} registrationsByDomain
 * @param {Set<string>} registrationNames
 */
export function ruleOfDomainRead(domain, read, registrationsByDomain, registrationNames) {
  const { registrations } = expandReadsFrom([domain, ...(read.readsFrom ?? [])], registrationsByDomain, registrationNames);
  return { kind: read.kind, life: read.life, tags: read.kind === "tagged" ? registrations : [] };
}
