// src/lib/crud/drizzle/cached.ts
// サービスの共有の読みの口 cached(D126 (2)(3)): 標準の読み get・list・search・count と手書きの読み define。
// - 芯は @/lib/cacheTags/server の defineCachedRead("use cache: remote" はそちらの 1 か所だけ)
// - 決まり(kind・life・読む登録)は宣言の表(生成物 src/registry/cacheRuleRegistry.ts)。lib は登録表を import しないので、
//   wiring(src/wiring/cacheRules.ts)が provideCacheRules で渡し、ここは呼ばれた時に引く(読み込みの順で壊れない)
// - 宣言の無い読み・表がまだ渡っていない時は直に読み、開発の時だけ知らせ 1 行(名前ごとに 1 回)
// - キャッシュタグ(D155 の 2 段): get = "<登録>:<id>"・"<登録>:*" + 読む登録 "<x>"、ほか = 読む登録 "<登録>"・"<x>"

import { cacheRowsTagOf, cacheTagOf, defineCachedRead, noteCachedReadTouch, type CacheArg, type CachedReadOptions } from "@/lib/cacheTags/server";
import type { CacheRule, CacheRuleTable } from "@/lib/cacheTags";
import { isDevelopment } from "@/lib/appEnv";

import type { BoundedSearchParams, CountParams, CountResult, PaginatedResult, WithOptions } from "../types";

/** 表の置き場(globalThis: 同じ process で lib の module が 2 つ読まれても 1 つ) */
const TABLE_KEY = Symbol.for("next-starter.crud.cacheRules");
type Holder = { [TABLE_KEY]?: CacheRuleTable };

/** 宣言の表を渡す(wiring が 1 回。後から渡し直すと置き換える) */
export function provideCacheRules(table: CacheRuleTable): void {
  (globalThis as Holder)[TABLE_KEY] = table;
}
const tableNow = (): CacheRuleTable | undefined => (globalThis as Holder)[TABLE_KEY];

/** JSON にできる search の引数(SQL を持つ extraWhere・extraOrderBy は書けない。要る読みは define に書く) */
export type CachedSearchParams = BoundedSearchParams & WithOptions;
/** JSON にできる count の引数 */
export type CachedCountParams = CountParams;
/** JSON にできる list の引数 */
export type CachedListOptions = WithOptions;

export type CachedReads<Select> = {
  /** 1 行を id で読む(キャッシュタグ: 行・登録の全部の行・読む登録) */
  get: (id: string) => Promise<Select | undefined>;
  list: (options?: CachedListOptions) => Promise<Select[]>;
  search: (params: CachedSearchParams) => Promise<PaginatedResult<Select>>;
  count: (params?: CachedCountParams) => Promise<CountResult>;
  /** 手書きの読み(domain.json の cache.reads.<名> の決まり、名前は "<ドメイン>.<名>")。モジュールの頭で 1 回 */
  define: <A extends CacheArg[], T>(name: string, body: (...args: A) => Promise<T>) => (...args: A) => Promise<T>;
};

/** 開発の時だけの知らせ(名前ごとに 1 回) */
const noted = new Set<string>();
function noteUndeclared(name: string, why: string): void {
  if (!isDevelopment() || noted.has(name)) return;
  noted.add(name);
  console.warn(JSON.stringify({ event: "cached read without a declaration", lib: "crud", read: name, why }));
}

/** 定義の名前(rule の鍵)の持ち主: 同じ "<ドメイン>.<名>" を 2 か所で define させない(D95 の重なり) */
const claimed = new Map<string, string>();
function claim(ruleKey: string, owner: string): void {
  const existing = claimed.get(ruleKey);
  if (existing && existing !== owner) throw new Error(`cached.define: "${ruleKey}" は ${existing} で定義済みです(名前は読みごとに 1 つ)`);
  claimed.set(ruleKey, owner);
}

/** 決まりと組んだキャッシュタグで読む。決まりが無ければ直に読む */
function readWith<A extends CacheArg[], T>(
  name: string,
  read: (options: CachedReadOptions, ...args: A) => Promise<T>,
  direct: (...args: A) => Promise<T>,
  ruleOf: (table: CacheRuleTable) => CacheRule | undefined,
  tagsOf: (rule: CacheRule, args: A) => string[],
): (...args: A) => Promise<T> {
  return (...args) => {
    const table = tableNow();
    const rule = table ? ruleOf(table) : undefined;
    if (!rule) {
      noteUndeclared(name, table ? "宣言が無い(キャッシュしないで直に読む)" : "宣言の表が渡っていない(src/wiring/cacheRules.ts を読む入口か確かめる)");
      return direct(...args);
    }
    return read({ rule, tags: tagsOf(rule, args) }, ...args);
  };
}

const listTags = (rule: CacheRule) => rule.tags.map((registration) => cacheTagOf(registration));

/** 手書きの読みを "<ドメイン>.<名>" の決まりで定義する。domainOf = 呼ばれた時にドメインを引く(サービスは表から、cachedReadsOf は固定) */
function defineHandRead<A extends CacheArg[], T>(engineName: string, ruleKeyOf: (table: CacheRuleTable) => string | undefined, body: (...args: A) => Promise<T>): (...args: A) => Promise<T> {
  const read = defineCachedRead(engineName, body);
  return readWith(
    engineName,
    read,
    body,
    (table) => {
      const ruleKey = ruleKeyOf(table);
      if (!ruleKey) return undefined;
      claim(ruleKey, engineName);
      return table.reads[ruleKey];
    },
    (rule) => listTags(rule),
  );
}

/** 表を持たないドメインも同じ口: ドメイン名から手書きの読みの define を得る */
export function cachedReadsOf(domain: string): Pick<CachedReads<never>, "define"> {
  return {
    define: (name, body) => {
      claim(`${domain}.${name}`, `${domain}.${name}`);
      return defineHandRead(`${domain}.${name}`, () => `${domain}.${name}`, body);
    },
  };
}

type ReadService<Select> = {
  get: (id: string) => Promise<Select | undefined>;
  list: (options?: WithOptions) => Promise<Select[]>;
  search: (params: BoundedSearchParams & WithOptions) => Promise<PaginatedResult<Select>>;
  count: (params?: CountParams) => Promise<CountResult>;
};

/** 登録 1 つの cached を作る(createCrudService が最後に付ける)。本体は渡したサービス(秘匿カラムの包みの後)を読む */
export function createCachedReads<Select>(registration: string, service: ReadService<Select>): CachedReads<Select> {
  const ruleOf = (table: CacheRuleTable) => table.registrations[registration];
  const others = (rule: CacheRule) => rule.tags.filter((name) => name !== registration).map((name) => cacheTagOf(name));

  const getBody = (id: string) => service.get(id);
  const listBody = (options?: CachedListOptions) => service.list(options);
  const searchBody = (params: CachedSearchParams) => service.search(params);
  const countBody = (params?: CachedCountParams) => service.count(params ?? {});

  return {
    get: readWith(`${registration}.get`, defineCachedRead(`${registration}.get`, getBody), getBody, ruleOf, (rule, [id]) => [cacheTagOf(registration, id), cacheRowsTagOf(registration), ...others(rule)]),
    list: readWith(`${registration}.list`, defineCachedRead(`${registration}.list`, listBody as (...args: CacheArg[]) => Promise<Select[]>), listBody as (...args: CacheArg[]) => Promise<Select[]>, ruleOf, listTags) as CachedReads<Select>["list"],
    search: readWith(`${registration}.search`, defineCachedRead(`${registration}.search`, searchBody as unknown as (...args: CacheArg[]) => Promise<PaginatedResult<Select>>), searchBody as unknown as (...args: CacheArg[]) => Promise<PaginatedResult<Select>>, ruleOf, listTags) as unknown as CachedReads<Select>["search"],
    count: readWith(`${registration}.count`, defineCachedRead(`${registration}.count`, countBody as (...args: CacheArg[]) => Promise<CountResult>), countBody as (...args: CacheArg[]) => Promise<CountResult>, ruleOf, listTags) as CachedReads<Select>["count"],
    define: (name, body) => defineHandRead(`${registration}#${name}`, (table) => (table.owners[registration] ? `${table.owners[registration]}.${name}` : undefined), body),
  };
}

/** 読みのメソッド(共有の読みの本体の中で呼ばれたら、読んだ登録を芯に知らせる。開発の書き漏れの警告が使う) */
const READ_METHOD_NAMES = ["list", "listWithDeleted", "get", "getWithDeleted", "count", "countWithDeleted", "search", "searchWithDeleted"] as const;

/** 読みのメソッドを包み、本体の中なら読んだ登録を知らせる(本体の外では何もしない) */
export function applyReadTouch<S extends object>(service: S, registration: string): S {
  const decorated = { ...service } as Record<string, unknown>;
  for (const name of READ_METHOD_NAMES) {
    const original = (service as Record<string, unknown>)[name];
    if (typeof original !== "function") continue;
    decorated[name] = function (this: unknown, ...args: unknown[]) {
      noteCachedReadTouch(registration);
      return (original as (...a: unknown[]) => unknown).apply(this, args);
    };
  }
  return decorated as S;
}
