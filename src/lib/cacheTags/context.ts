// src/lib/cacheTags/context.ts — キャッシュタグを集める範囲(node の AsyncLocalStorage)。server だけが読む(入口 ./server)

import { AsyncLocalStorage } from "node:async_hooks";
import { revalidateTag } from "next/cache";

import { cacheRulesNow } from "./rules";
import { cacheRowsTagOf, cacheTagOf } from "./tag";

/**
 * 書き込みの要求の範囲で「捨てるキャッシュタグ(タグ)」を集め、要求の終わりにまとめて捨てる。
 *
 * - 書き込みの側(全部の CRUD の書き込みが自分で、生の SQL の書き込みは手で)は `markCacheTags(登録, ids?)` を呼ぶだけ。DB にも Next にも触れない
 * - 入口(route factory など)が `runWithCacheTags(fn)` で包み、fn の後に集めたキャッシュタグのうち、宣言の表の invalidated に載る
 *   登録の物だけを `revalidateTag(tag, { expire: 0 })` へ渡す(次の読みが待って読み直す = 書いた直後に古い値を返さない、D126 (5))。
 *   表がまだ渡っていない process では全部を渡す(余分に消すのは無害)
 * - 範囲の外(pnpm task・起動時・test)では捨てられない(revalidateTag は Next の要求の中だけ)。
 *   投げずに数えて 1 行記録する。永続の再送は持たない
 */
/** キャッシュタグ → その登録(入口が表の invalidated で選ぶ) */
type CacheTagStore = { tags: Map<string, string> };

const cacheTagStore = new AsyncLocalStorage<CacheTagStore>();

/** キャッシュタグを捨てる関数。既定は next/cache の revalidateTag(tag, { expire: 0 })。test が差し替える */
export type RevalidateTag = (tag: string) => void | Promise<void>;

export type RunWithCacheTagsDeps = {
  revalidate?: RevalidateTag;
};

/** 失敗の記録に載せるキャッシュタグの数の上限(頭から) */
const LOGGED_TAGS = 5;

const defaultRevalidate: RevalidateTag = (tag) => {
  revalidateTag(tag, { expire: 0 });
};

/** 範囲の外で印が付けられた回数(この process の中、記録の行に載せる) */
let untrackedCount = 0;

/** その登録のキャッシュタグを消す意味があるか(表が無ければ分からないので有る) */
function invalidates(registration: string): boolean {
  const table = cacheRulesNow();
  return !table || table.invalidated.includes(registration);
}

/**
 * 登録 registration を書いた印を今の要求の範囲に積む(D155 の 2 段): 登録 "<登録>" と、ids があればその行 "<登録>:<id>"、
 * ids が無ければ登録の全部の行 "<登録>:*"(どの行を書いたか分からない書き込み)。ids が空の配列なら登録だけ(行を書いていない)。
 * 宣言の表の cascades に子があれば、子の登録と子の全部の行も積む(外部キーの連鎖、D170)。
 * crud の書き込み・db の入口の自動の積み・executeWrite はみなここを通る。同じキャッシュタグは 1 つ。
 * 範囲の外では投げずに、キャッシュに載る登録(宣言の表の invalidated)の時だけ数えて記録の 1 行(console.warn の JSON)を出す。
 */
export function markCacheTags(registration: string, ids?: readonly (string | number)[]): void {
  const own = [cacheTagOf(registration), ...(ids === undefined ? [cacheRowsTagOf(registration)] : ids.map((id) => cacheTagOf(registration, id)))];
  // 外部キーの連鎖の子(孫まで): 親の行の書き込みで変わりうるので、子の登録と子の全部の行も積む(D170。どの子の行かは分からない)
  const children = cacheRulesNow()?.cascades[registration] ?? [];
  const marked: Array<[string, string]> = [
    ...own.map((tag): [string, string] => [tag, registration]),
    ...children.flatMap((child): Array<[string, string]> => [
      [cacheTagOf(child), child],
      [cacheRowsTagOf(child), child],
    ]),
  ];
  const tags = marked.map(([tag]) => tag);
  const store = cacheTagStore.getStore();
  if (!store) {
    if (!marked.some(([, owner]) => invalidates(owner))) return;
    untrackedCount += 1;
    console.warn(
      JSON.stringify({
        event: "cache tags not revalidated outside a request",
        lib: "cacheTags",
        count: untrackedCount,
        tags: tags.slice(0, LOGGED_TAGS),
        tagCount: tags.length,
      }),
    );
    return;
  }

  for (const [tag, owner] of marked) store.tags.set(tag, owner);
}

/**
 * キャッシュタグを集める範囲を敷いて `fn` を走らせ、終わりに(成功でも throw でも)集めたキャッシュタグをまとめて捨てる。
 * - throw でも捨てる: 書き込みが途中で確定していても古い値を残さない(余分に捨てるのは無害)
 * - 既に範囲の中なら新しい範囲を敷かず外側に積む(捨てるのは外側の終わりに 1 回)
 * - 捨てるのに失敗しても要求は成功させ、記録の 1 行(console.error の JSON)を出す
 */
export async function runWithCacheTags<T>(fn: () => Promise<T> | T, deps: RunWithCacheTagsDeps = {}): Promise<T> {
  if (cacheTagStore.getStore()) return await fn();

  const store: CacheTagStore = { tags: new Map<string, string>() };
  try {
    return await cacheTagStore.run(store, fn);
  } finally {
    await flushCacheTags(store.tags, deps.revalidate ?? defaultRevalidate);
  }
}

async function flushCacheTags(marked: Map<string, string>, revalidate: RevalidateTag): Promise<void> {
  const tags = [...marked].filter(([, registration]) => invalidates(registration)).map(([tag]) => tag);
  if (tags.length === 0) return;

  const failed: string[] = [];
  let firstError: unknown;
  for (const tag of tags) {
    try {
      await revalidate(tag);
    } catch (error) {
      failed.push(tag);
      firstError ??= error;
    }
  }
  if (failed.length === 0) return;

  console.error(
    JSON.stringify({
      event: "cache tags revalidate failed",
      lib: "cacheTags",
      tagCount: tags.length,
      failedCount: failed.length,
      tags: failed.slice(0, LOGGED_TAGS),
      error: firstError instanceof Error ? firstError.message : String(firstError),
    }),
  );
}
