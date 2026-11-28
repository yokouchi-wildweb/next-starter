// src/lib/cacheTags の表の名前の口のテスト(tables.ts): 表 → 登録で登録と登録の全部の行を積む、crud の書き込みの間はその登録だけ止める、
// 表に無い名前は名前ごとに 1 回の記録、表がまだ渡っていなければ何も積まない(D163)。実行: pnpm test src/lib/cacheTags
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });

const { markTablesWritten, provideCacheRules, registrationOfTable, runCrudWrite, runWithCacheTags } = await import("./server.ts");

let warns: string[] = [];
beforeEach(() => {
  warns = [];
  mock.method(console, "warn", (line: string) => warns.push(line));
});
afterEach(() => mock.restoreAll());

const recorder = () => {
  const seen: string[] = [];
  return { seen, revalidate: (tag: string) => void seen.push(tag) };
};

test("表がまだ渡っていない: 登録は引けず、何も積まない・記録しない", async () => {
  assert.equal(registrationOfTable("posts"), undefined);
  const r = recorder();
  await runWithCacheTags(() => markTablesWritten(["posts"]), r);
  assert.deepEqual(r.seen, []);
  assert.deepEqual(warns, []);
});

test("表 → 登録で登録と登録の全部の行を積む(同じ表は 1 つ)。表に無い名前は名前ごとに 1 回だけ記録", async () => {
  provideCacheRules({ registrations: {}, reads: {}, invalidated: ["post", "postTag"], owners: {}, tables: { posts: "post", post_tags: "postTag" }, cascades: {} });
  assert.equal(registrationOfTable("post_tags"), "postTag");
  const r = recorder();
  await runWithCacheTags(() => {
    markTablesWritten(["posts", "posts", "post_tags", "stray"]);
    markTablesWritten(["stray"]);
  }, r);
  assert.deepEqual(r.seen, ["post", "post:*", "postTag", "postTag:*"]);
  assert.equal(warns.length, 1);
  assert.deepEqual(JSON.parse(warns[0]!), { event: "written table has no registration", lib: "cacheTags", table: "stray" });
});

test("runCrudWrite: crud の書き込みの間はその登録の表だけ止め(入れ子は外側の分も)、別の登録の表は積む。抜けた後は積む", async () => {
  provideCacheRules({ registrations: {}, reads: {}, invalidated: ["post", "postTag", "tag"], owners: {}, tables: { posts: "post", post_tags: "postTag", tags: "tag" }, cascades: {} });
  const r = recorder();
  await runWithCacheTags(async () => {
    const value = await runCrudWrite("post", async () => {
      markTablesWritten(["posts", "post_tags"]);
      await runCrudWrite("tag", async () => markTablesWritten(["posts", "tags"]));
      return "ok";
    });
    assert.equal(value, "ok");
    markTablesWritten(["tags"]);
  }, r);
  assert.deepEqual(r.seen, ["postTag", "postTag:*", "tag", "tag:*"]);
  const after = recorder();
  await runWithCacheTags(() => markTablesWritten(["posts"]), after);
  assert.deepEqual(after.seen, ["post", "post:*"]);
});
