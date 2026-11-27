// src/lib/cacheTags/cacheKey.ts — 共有の読みの引数を鍵の文字列にする(D126 (4))。server だけが読む(入口 ./server)
// 引数は JSON にできる値だけ: 素の値(文字列・有限の数・真偽・null)・入れ子の配列と素のオブジェクト。
// 型で関数・Date・クラス・undefined を止め、型の外から来る値(any・JSON 由来・as)は実行時に確かめて投げる。

import { isPlainObject } from "@/lib/plainObject/index.mjs";

/** 共有の読みの引数に書ける値 */
export type CacheArg = string | number | boolean | null | readonly CacheArg[] | { readonly [key: string]: CacheArg };

/** 引数が JSON にできる値でない(読みの書き方の誤り。置き場の失敗ではないので直の読みに替えない) */
export class CacheArgError extends TypeError {
  constructor(message: string) {
    super(message);
    this.name = "CacheArgError";
  }
}

function describe(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "function") return "関数";
  if (typeof value === "symbol") return "symbol";
  if (typeof value === "bigint") return "bigint";
  if (typeof value === "number") return String(value);
  const proto = value && typeof value === "object" ? Object.getPrototypeOf(value) : null;
  return proto?.constructor?.name ? `${proto.constructor.name} のインスタンス` : typeof value;
}

/** 値 → 鍵の順をそろえた JSON(配列の順はそのまま、オブジェクトの鍵は名前順) */
function canonical(value: unknown, at: string, seen: Set<object>): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new CacheArgError(`共有の読みの引数 ${at} に ${describe(value)} は渡せません(有限の数だけ)`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value) || isPlainObject(value)) {
    if (seen.has(value)) throw new CacheArgError(`共有の読みの引数 ${at} が循環しています`);
    seen.add(value);
    const text = Array.isArray(value)
      ? `[${value.map((item, index) => canonical(item, `${at}[${index}]`, seen)).join(",")}]`
      : `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${canonical(value[key], `${at}.${key}`, seen)}`)
          .join(",")}}`;
    seen.delete(value);
    return text;
  }
  throw new CacheArgError(`共有の読みの引数 ${at} に ${describe(value)} は渡せません(JSON にできる値だけ: 文字列・数・真偽・null・配列・素のオブジェクト)`);
}

/** 引数の並び → 鍵の文字列(同じ値なら鍵の順が違っても同じ文字列)。JSON にできない値は CacheArgError */
export function cacheKeyOf(args: readonly unknown[]): string {
  return canonical(args, "args", new Set());
}

/** 鍵の文字列 → 引数の並び(本体に渡す) */
export function argsOfCacheKey(key: string): CacheArg[] {
  return JSON.parse(key) as CacheArg[];
}
