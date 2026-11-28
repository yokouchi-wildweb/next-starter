// src/lib/cacheTags のテスト(revalidate は deps で差し替える)。markCacheTags(登録, ids?) の 2 段のキャッシュタグ(D155)と、
// 入口が宣言の表の invalidated に載る登録の物だけを消すこと(D126 (5)、表の無い process は全部)。実行: pnpm test src/lib/cacheTags
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

// next/cache は Next の要求の外では読めない(既定の revalidate は使わない)
mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });

const { cacheRowsTagOf, cacheTagOf, markCacheTags, provideCacheRules, runWithCacheTags } = await import("./server.ts");

let warns: string[] = [];
let errors: string[] = [];
beforeEach(() => {
  warns = [];
  errors = [];
  mock.method(console, "warn", (line: string) => warns.push(line));
  mock.method(console, "error", (line: string) => errors.push(line));
});
afterEach(() => mock.restoreAll());

const recorder = () => {
  const seen: string[] = [];
  return { seen, revalidate: (tag: string) => void seen.push(tag) };
};

test("cacheTagOf・cacheRowsTagOf: ドメインのキャッシュタグ・行のキャッシュタグ・行の全部のキャッシュタグ、空・: 入り・id \"*\"・256 字超は投げる", () => {
  assert.equal(cacheTagOf("post"), "post");
  assert.equal(cacheTagOf("post", "a1"), "post:a1");
  assert.equal(cacheTagOf("post", 42), "post:42");
  assert.throws(() => cacheTagOf(""), /domain が空/);
  assert.throws(() => cacheTagOf("post", ""), /id が空/);
  assert.throws(() => cacheTagOf("a:b"), /":" は使えません/);
  assert.equal(cacheTagOf("p", "x".repeat(254)).length, 256);
  assert.throws(() => cacheTagOf("p", "x".repeat(255)), /256 字を超えます/);
  assert.equal(cacheRowsTagOf("post"), "post:*");
  assert.throws(() => cacheTagOf("post", "*"), /行の全部のキャッシュタグの印/);
  assert.throws(() => cacheRowsTagOf(""), /domain が空/);
});

test("markCacheTags(登録, ids?): 登録 + 行(ids)か登録の全部の行(ids 無し)、空の ids は登録だけ。入口の終わりにまとめて捨てる(重複は 1 つ)", async () => {
  const r = recorder();
  const value = await runWithCacheTags(async () => {
    markCacheTags("post", ["1"]);
    await Promise.resolve();
    markCacheTags("post", [1, "1"]);
    markCacheTags("user");
    markCacheTags("tag", []);
    assert.deepEqual(r.seen, [], "fn の途中では捨てない");
    return "ok";
  }, r);
  assert.equal(value, "ok");
  assert.deepEqual(r.seen, ["post", "post:1", "user", "user:*", "tag"]);
  assert.deepEqual(warns, []);
});

test("runWithCacheTags: fn が throw しても積んだ分は捨て、throw はそのまま返す", async () => {
  const r = recorder();
  await assert.rejects(
    runWithCacheTags(async () => {
      markCacheTags("order", [3]);
      throw new Error("boom");
    }, r),
    /boom/,
  );
  assert.deepEqual(r.seen, ["order", "order:3"]);
});

test("runWithCacheTags: 入れ子は外側に積み、外側の終わりに 1 回だけ捨てる。積んでいなければ revalidate を呼ばない", async () => {
  const outer = recorder();
  const inner = recorder();
  await runWithCacheTags(async () => {
    markCacheTags("a", []);
    await runWithCacheTags(() => markCacheTags("b", []), inner);
    assert.deepEqual(outer.seen, [], "内側の終わりでは捨てない");
  }, outer);
  assert.deepEqual(inner.seen, []);
  assert.deepEqual(outer.seen, ["a", "b"]);
  const empty = recorder();
  await runWithCacheTags(async () => "x", empty);
  assert.deepEqual(empty.seen, []);
});

test("runWithCacheTags: 捨てるのに失敗しても要求は成功、残りのキャッシュタグも捨て、記録の 1 行(console.error の JSON)", async () => {
  const seen: string[] = [];
  const value = await runWithCacheTags(
    () => {
      markCacheTags("x", ["y", "z"]);
      return "done";
    },
    {
      revalidate: (tag) => {
        seen.push(tag);
        if (tag === "x:y") throw new Error("Invariant: revalidateTag outside a request");
      },
    },
  );
  assert.equal(value, "done");
  assert.deepEqual(seen, ["x", "x:y", "x:z"]);
  assert.equal(errors.length, 1);
  const line = JSON.parse(errors[0]!);
  assert.equal(line.event, "cache tags revalidate failed");
  assert.equal(line.tagCount, 3);
  assert.equal(line.failedCount, 1);
  assert.deepEqual(line.tags, ["x:y"]);
  assert.match(line.error, /Invariant/);
});

test("表が渡った後: 入口は invalidated に載る登録の物だけを捨て、範囲の外の記録も invalidated の登録だけ(キャッシュタグは頭の 5 件まで)", async () => {
  provideCacheRules({ registrations: {}, reads: {}, invalidated: ["post"], owners: {}, tables: {}, cascades: {} });
  const r = recorder();
  await runWithCacheTags(async () => {
    markCacheTags("post", ["1"]);
    markCacheTags("plain", ["2"]);
  }, r);
  assert.deepEqual(r.seen, ["post", "post:1"], "宣言の無い登録の印は捨てない");
  assert.doesNotThrow(() => markCacheTags("plain"));
  assert.equal(warns.length, 0, "キャッシュに載らない登録の範囲の外の書き込みは記録しない");
  markCacheTags("post");
  markCacheTags("post", ["a", "b", "c", "d", "e"]);
  assert.equal(warns.length, 2);
  const first = JSON.parse(warns[0]!);
  const second = JSON.parse(warns[1]!);
  assert.equal(first.event, "cache tags not revalidated outside a request");
  assert.deepEqual(first.tags, ["post", "post:*"]);
  assert.equal(second.count, first.count + 1);
  assert.equal(second.tagCount, 6);
  assert.deepEqual(second.tags, ["post", "post:a", "post:b", "post:c", "post:d"]);
});

test("外部キーの連鎖(D170): 親の印は宣言の表の cascades の子(孫まで)の登録と全部の行も積み、入口は子の登録で invalidated を見る", async () => {
  provideCacheRules({
    registrations: {},
    reads: {},
    invalidated: ["order", "orderLine"],
    owners: {},
    tables: {},
    cascades: { order: ["note", "orderLine"], user: ["note", "order", "orderLine"] },
  });
  const r = recorder();
  await runWithCacheTags(async () => {
    markCacheTags("order", ["7"]);
    markCacheTags("note", ["1"]);
  }, r);
  assert.deepEqual(r.seen, ["order", "order:7", "orderLine", "orderLine:*"], "note は invalidated に無いので捨てない");
  const parent = recorder();
  await runWithCacheTags(() => markCacheTags("user", ["u"]), parent);
  assert.deepEqual(parent.seen, ["order", "order:*", "orderLine", "orderLine:*"], "user 自身は invalidated に無い、子と孫は積む");
  warns = [];
  markCacheTags("user", ["u"]);
  assert.equal(warns.length, 1, "範囲の外: 子が invalidated に載れば記録する");
});
