// src/lib/crud/drizzle/cached.ts のテスト(D126 (2)(3)(7)・D155)。next/cache は差し替える(node では "use cache: remote" は効かず本体が毎回走る)。
// 守ること: 表が渡っていない・宣言の無い読みは直に読み開発だけ知らせ、宣言のある読みはキャッシュタグ(2 段)と寿命を置き場に渡す、
// define は "<ドメイン>.<名>" の決まり(サービスの define は表の owners でドメインを引く)、同じ "<ドメイン>.<名>" の 2 つ目の定義は投げる、
// SQL の引数は JSON でないので投げる、開発の時は本体が読んだ登録の書き漏れを警告
// 実行: pnpm test src/lib/crud
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

const seen: { tags: string[][]; life: unknown[] } = { tags: [], life: [] };
mock.module("next/cache", {
  namedExports: {
    revalidateTag: () => {},
    cacheLife: (life: unknown) => void seen.life.push(life),
    cacheTag: (...tags: string[]) => void seen.tags.push(tags),
  },
});

const { applyReadTouch, cachedReadsOf, createCachedReads } = await import("./cached.ts");
const { CacheArgError, provideCacheRules } = await import("@/lib/cacheTags/server");
const { setAppEnv } = await import("@/lib/appEnv");

type Row = { id: string };
const calls: string[] = [];
const stub = {
  get: async (id: string) => (calls.push(`get:${id}`), { id }),
  list: async () => (calls.push("list"), [] as Row[]),
  search: async () => (calls.push("search"), { results: [] as Row[], total: 0 }),
  count: async () => (calls.push("count"), { total: 3 }),
};
const table = {
  registrations: {
    post: { domain: "post", kind: "tagged" as const, life: "hours" as const, tags: ["post", "user"] },
    tag: { domain: "tag", kind: "ttl" as const, life: "minutes" as const, tags: [] },
  },
  reads: {
    "feed.timeline": { kind: "tagged" as const, life: "hours" as const, tags: ["post"] },
    "post.ranking": { kind: "tagged" as const, life: "hours" as const, tags: ["post", "postComment"] },
  },
  invalidated: ["post", "postComment", "user"],
  owners: { post: "post", postComment: "post", tag: "tag", user: "user" },
  tables: {},
  cascades: {},
};

let warns: string[] = [];
let errors: string[] = [];
let restoreEnv: () => void = () => {};
beforeEach(() => {
  seen.tags = [];
  seen.life = [];
  calls.length = 0;
  warns = [];
  errors = [];
  mock.method(console, "warn", (line: string) => warns.push(line));
  mock.method(console, "error", (line: string) => errors.push(line));
  restoreEnv = setAppEnv("development");
});
afterEach(() => {
  mock.restoreAll();
  restoreEnv();
});

test("表が渡っていない時は直に読み、開発の時だけ知らせ 1 行(名前ごとに 1 回)", async () => {
  const reads = createCachedReads<Row>("early", stub);
  assert.deepEqual(await reads.get("1"), { id: "1" });
  await reads.get("2");
  assert.deepEqual(seen.tags, [], "置き場を通らない");
  assert.equal(warns.length, 1);
  assert.match(warns[0], /"event":"cached read without a declaration".*"read":"early\.get".*宣言の表が渡っていない/);
});

test("宣言のある登録: get は行・登録の全部の行・読む登録、search・list・count は登録 + 読む登録、寿命を渡す", async () => {
  provideCacheRules(table);
  const reads = createCachedReads<Row>("post", stub);
  assert.deepEqual(await reads.get("1"), { id: "1" });
  await reads.search({ limit: 10, searchQuery: "a" });
  await reads.list();
  await reads.count({ searchQuery: "a" });
  assert.deepEqual(seen.tags, [["post:1", "post:*", "user"], ["post", "user"], ["post", "user"], ["post", "user"]]);
  assert.deepEqual(seen.life, ["hours", "hours", "hours", "hours"]);
  assert.deepEqual(calls, ["get:1", "search", "list", "count"]);
});

test("ttl はキャッシュタグを付けない。宣言の無い登録は直に読み知らせ", async () => {
  provideCacheRules(table);
  await createCachedReads<Row>("tag", stub).get("1");
  assert.deepEqual(seen.tags, []);
  assert.deepEqual(seen.life, ["minutes"]);
  await createCachedReads<Row>("plain", stub).get("1");
  assert.match(warns.join("\n"), /"read":"plain\.get".*宣言が無い/);
});

test("define: cachedReadsOf(ドメイン) と サービスの define(owners でドメインを引く)は \"<ドメイン>.<名>\" の決まりで読む", async () => {
  provideCacheRules(table);
  const timeline = cachedReadsOf("feed").define("timeline", async (page: number) => `page ${page}`);
  assert.equal(await timeline(2), "page 2");
  const ranking = createCachedReads<Row>("postComment", stub).define("ranking", async () => "top");
  assert.equal(await ranking(), "top");
  assert.deepEqual(seen.tags, [["post"], ["post", "postComment"]]);
});

test("同じ \"<ドメイン>.<名>\" を別の所で define すると投げる(D95 の重なり)", async () => {
  provideCacheRules(table);
  const first = createCachedReads<Row>("post", stub).define("dup", async () => 1);
  await first();
  const second = createCachedReads<Row>("postComment", stub).define("dup", async () => 2);
  await assert.rejects(async () => second(), /"post\.dup" は post#dup で定義済み/);
});

test("JSON でない引数(SQL のオブジェクトなど)は投げる", async () => {
  provideCacheRules(table);
  class Sql {}
  const reads = createCachedReads<Row>("post", stub);
  await assert.rejects(async () => reads.search({ limit: 10, extraWhere: new Sql() } as never), (error: unknown) => error instanceof CacheArgError);
});

test("開発の書き漏れの警告: 本体が読んだ登録がキャッシュタグに無ければ名指す", async () => {
  provideCacheRules(table);
  const user = applyReadTouch({ get: async (id: string) => ({ id }) }, "user");
  const comment = applyReadTouch({ get: async (id: string) => ({ id }) }, "postComment");
  const reads = createCachedReads<Row>("post", {
    ...stub,
    get: async (id: string) => {
      await user.get(id);
      await comment.get(id);
      return { id };
    },
  });
  await reads.get("9");
  assert.match(errors.join("\n"), /"event":"cached read touched undeclared tables".*"read":"post\.get".*"missing":\["postComment"\]/);
});
