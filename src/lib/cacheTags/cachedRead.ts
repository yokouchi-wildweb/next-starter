// src/lib/cacheTags/cachedRead.ts — 共有の読みの芯(server だけ、入口 ./server)。"use cache: remote" を書くのはこの lib の中だけ。
// 決まり(kind・life、宣言の表 src/registry/cacheRuleRegistry.ts から)・組んだキャッシュタグ・引数を受け、共有の置き場で読む。
// - 引数は鍵の順をそろえた文字列にして置き場に渡す(./cacheKey.ts)。長すぎる鍵はキャッシュせず直に読む
// - 置き場の返事を待つ間だけ上限(config の storeWaitMs)。本体が始まった後は切らない(D108)
// - 本体の始まりと例外は回(世代)ごとの印で見分け、その回を見た呼び手だけへ渡し、渡し終えてから印を片付ける(D113)
// - 本体の例外(redirect・notFound・DomainError を含む)は投げ直す(本体 1 回)。置き場の失敗・時間切れは記録 1 行 + 直の読み(D95・D96)

import { AsyncLocalStorage } from "node:async_hooks";
import { cacheLife, cacheTag } from "next/cache";

import { isDevelopment } from "@/lib/appEnv";

import { CACHE_MAX_KEY_LENGTH } from "./limits.mjs";
import { argsOfCacheKey, cacheKeyOf, type CacheArg } from "./cacheKey";
import { cacheTagsConfig } from "./config";
import type { CacheRuleKind, CacheRuleLife } from "./types";

/** 1 回の読みに当てる決まり(宣言の表の行の kind・life) */
export type CachedReadRule = { kind: CacheRuleKind; life: CacheRuleLife };

/** 呼ぶたびに渡すもの: 決まりと、組んだキャッシュタグ(cacheTagOf / cacheRowsTagOf で作る。ttl は使わない) */
export type CachedReadOptions = { rule: CachedReadRule; tags: readonly string[] };

type Body = (...args: CacheArg[]) => Promise<unknown>;

/** 置き場への呼び出し: 名前・寿命・キャッシュタグ・鍵を受け、置き場の中で run(name, key, tags) を呼ぶ(当たりなら呼ばない) */
export type StoreCall = (name: string, life: CacheRuleLife, tags: string[], key: string) => Promise<unknown>;

/** 本体の 1 回(世代) */
type Generation = { running: boolean; failed: boolean; error: unknown; viewers: number };
/** 1 回の呼び出し: 待っている間に始まった回を覚える */
type Caller = { seen: Generation[] };
type Marks = { waiting: Set<Caller>; generations: Set<Generation> };

type EngineDeps = {
  /** 置き場への呼び出し(既定 = "use cache: remote" の体)。試しが差し替える */
  store?: (engine: CachedReadEngine) => StoreCall;
  /** 待ちの上限(ミリ秒、既定 config の storeWaitMs) */
  storeWaitMs?: number;
  /** 記録の 1 行(既定 console.error) */
  log?: (line: string) => void;
  /** 開発の時の書き漏れの警告を出すか(既定 = APP_ENV が development) */
  dev?: () => boolean;
};

export type CachedReadEngine = {
  define: <A extends CacheArg[], T>(name: string, body: (...args: A) => Promise<T>) => (options: CachedReadOptions, ...args: A) => Promise<T>;
  /** 置き場の中で本体を回す(印を書く)。置き場の体だけが呼ぶ。tags = その読みのキャッシュタグ(開発の書き漏れの警告が比べる) */
  run: (name: string, key: string, tags?: readonly string[]) => Promise<unknown>;
};

/** 本体の範囲(本体の中で敷く。呼び手の範囲は "use cache" の本体の中で見えない): 本体が読んだ登録 */
const touchStore = new AsyncLocalStorage<Set<string>>();

/**
 * 共有の読みの本体の中で、読んだ登録を知らせる(crud の読みのメソッドが開発の時だけ呼ぶ)。本体の外では何もしない。
 * 本体が走った回(取りこぼし)に、読んだ登録が読みのキャッシュタグの登録に無ければ開発の時だけ警告 1 行(D126 (7))
 */
export function noteCachedReadTouch(registration: string): void {
  touchStore.getStore()?.add(registration);
}

/** キャッシュタグ "<登録>" / "<登録>:<id>" / "<登録>:*" → 登録の名前 */
const registrationOfTag = (tag: string) => tag.split(":")[0];

const markKey = (name: string, key: string) => `${name}\u0000${key}`;

/** 芯を作る(既定の芯は下の 1 つ。試しは置き場と待ちの上限を差し替えて作る) */
export function createCachedReadEngine(deps: EngineDeps = {}): CachedReadEngine {
  const bodies = new Map<string, Body>();
  const marks = new Map<string, Marks>();
  const log = deps.log ?? ((line: string) => console.error(line));
  const dev = deps.dev ?? isDevelopment;

  const marksOf = (k: string) => {
    let entry = marks.get(k);
    if (!entry) {
      entry = { waiting: new Set(), generations: new Set() };
      marks.set(k, entry);
    }
    return entry;
  };
  const tidy = (k: string, entry: Marks) => {
    for (const generation of entry.generations) if (!generation.running && generation.viewers === 0) entry.generations.delete(generation);
    if (entry.waiting.size === 0 && entry.generations.size === 0 && marks.get(k) === entry) marks.delete(k);
  };

  const record = (name: string, reason: "store-failed" | "store-timeout" | "key-too-long", detail: Record<string, unknown>) =>
    log(JSON.stringify({ event: "cache read fell back to the database", lib: "cacheTags", read: name, reason, ...detail }));

  async function run(name: string, key: string, tags: readonly string[] = []): Promise<unknown> {
    const body = bodies.get(name);
    if (!body) throw new Error(`cachedRead: "${name}" の読みがこの process で定義されていません`);
    const k = markKey(name, key);
    const entry = marksOf(k);
    const generation: Generation = { running: true, failed: false, error: undefined, viewers: 0 };
    entry.generations.add(generation);
    for (const caller of entry.waiting) {
      caller.seen.push(generation);
      generation.viewers += 1;
    }
    try {
      if (!dev() || tags.length === 0) return await body(...argsOfCacheKey(key));
      const touched = new Set<string>();
      const value = await touchStore.run(touched, () => body(...argsOfCacheKey(key)));
      const declared = new Set(tags.map(registrationOfTag));
      const missing = [...touched].filter((registration) => !declared.has(registration)).sort();
      if (missing.length > 0) {
        log(JSON.stringify({ event: "cached read touched undeclared tables", lib: "cacheTags", read: name, missing, hint: "readsFrom に書き足す(書き込みで消えない)" }));
      }
      return value;
    } catch (error) {
      generation.failed = true;
      generation.error = error;
      throw error;
    } finally {
      generation.running = false;
      tidy(k, entry);
    }
  }

  const engine: CachedReadEngine = { define, run };
  const storeCall = deps.store ? deps.store(engine) : defaultStore;

  async function read(name: string, options: CachedReadOptions, args: CacheArg[], direct: () => Promise<unknown>): Promise<unknown> {
    const key = cacheKeyOf(args);
    if (key.length > CACHE_MAX_KEY_LENGTH) {
      record(name, "key-too-long", { keyLength: key.length, limit: CACHE_MAX_KEY_LENGTH });
      return direct();
    }
    const tags = options.rule.kind === "tagged" ? [...options.tags] : [];
    const k = markKey(name, key);
    const entry = marksOf(k);
    const caller: Caller = { seen: [] };
    for (const generation of entry.generations) {
      if (!generation.running) continue;
      caller.seen.push(generation);
      generation.viewers += 1;
    }
    entry.waiting.add(caller);
    const leave = () => {
      entry.waiting.delete(caller);
      for (const generation of caller.seen) generation.viewers -= 1;
      tidy(k, entry);
    };
    const stored = storeCall(name, options.rule.life, tags, key);
    stored.catch(() => {}); // 時間切れで見捨てた呼び出しの失敗を未処理にしない
    const waitMs = deps.storeWaitMs ?? cacheTagsConfig.storeWaitMs;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const first = await Promise.race([
        stored.then((value) => ({ settled: "value" as const, value }), (error: unknown) => ({ settled: "error" as const, error })),
        new Promise<{ settled: "timeout" }>((resolve) => {
          timer = setTimeout(() => resolve({ settled: "timeout" }), waitMs);
        }),
      ]);
      let outcome = first;
      if (outcome.settled === "timeout") {
        // 本体が始まった回を見ていれば切らずに待つ(本体を 2 度走らせない)。見ていなければ置き場の待ちの時間切れ
        if (caller.seen.length === 0) {
          record(name, "store-timeout", { waitMs });
          leave();
          return await direct();
        }
        outcome = await stored.then((value) => ({ settled: "value" as const, value }), (error: unknown) => ({ settled: "error" as const, error }));
      }
      if (outcome.settled === "value") {
        leave();
        return outcome.value;
      }
      // 失敗: 見た回の本体が失敗していればその例外を投げ直す(後の回ほど新しい)。そうでなければ置き場の失敗
      const failed = [...caller.seen].reverse().find((generation) => generation.failed);
      leave();
      if (failed) throw failed.error;
      record(name, "store-failed", { error: outcome.error instanceof Error ? outcome.error.message : String(outcome.error) });
      return await direct();
    } finally {
      clearTimeout(timer);
      if (entry.waiting.has(caller)) leave();
    }
  }

  function define<A extends CacheArg[], T>(name: string, body: (...args: A) => Promise<T>): (options: CachedReadOptions, ...args: A) => Promise<T> {
    if (!name) throw new Error("cachedRead: name を書いてください");
    const stored = body as unknown as Body;
    const existing = bodies.get(name);
    if (existing && existing !== stored && String(existing) !== String(body)) {
      throw new Error(`cachedRead: "${name}" は別の読みで定義済みです(名前は読みごとに 1 つ)`);
    }
    bodies.set(name, stored);
    return (options, ...args) => read(name, options, args, () => body(...args)) as Promise<T>;
  }

  return engine;
}

/** 寿命を cacheLife に渡す(preset は名前ごとに別の重なりなので和の型のままでは渡せない) */
function applyLife(life: CacheRuleLife): void {
  switch (life) {
    case "minutes":
      return cacheLife("minutes");
    case "hours":
      return cacheLife("hours");
    case "days":
      return cacheLife("days");
    case "weeks":
      return cacheLife("weeks");
    case "max":
      return cacheLife("max");
    default:
      return cacheLife(life);
  }
}

/** 既定の芯の置き場の体: 共有の置き場(next.config の cacheHandlers の remote)。鍵 = この関数 + 名前・寿命・キャッシュタグ・鍵の文字列 */
async function remoteRead(name: string, life: CacheRuleLife, tags: string[], key: string): Promise<unknown> {
  "use cache: remote";
  applyLife(life);
  if (tags.length > 0) cacheTag(...tags);
  return defaultEngine.run(name, key, tags);
}
const defaultStore: StoreCall = (name, life, tags, key) => remoteRead(name, life, tags, key);

const defaultEngine = createCachedReadEngine();

/**
 * 読み `body` を名前 `name` で定義し、共有の置き場で覚える読み `(options, ...args)` を返す(モジュールの頭で 1 回)。
 * options = 決まり(宣言の表の kind・life)と組んだキャッシュタグ。args は JSON にできる値だけ(CacheArg)。
 * 同じ名前の別の読みは投げる(同じ定義の読み直し = 開発中の再読み込みは置き換える)
 */
export const defineCachedRead = defaultEngine.define;
