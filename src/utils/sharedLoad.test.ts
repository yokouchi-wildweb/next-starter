// 読み込みを 1 つにまとめる道具(./sharedLoad.ts)の検査
// 実行: pnpm test src/utils/sharedLoad.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { createSharedLoad } from "./sharedLoad";

test("同時の呼び出しは 1 回の読み込みを分け合い、読めた後は読まない", async () => {
  let loads = 0;
  const load = createSharedLoad(async () => ({ n: ++loads }));
  const [a, b] = await Promise.all([load(), load()]);
  assert.equal(a, b);
  assert.equal(await load(), a);
  assert.equal(loads, 1);
});

test("失敗は待っていた全員に届き、覚えない。次の呼び出しで読み直す", async () => {
  let loads = 0;
  const offline = new Error("offline");
  const load = createSharedLoad(async () => {
    loads += 1;
    if (loads === 1) throw offline;
    return "ok";
  });
  const failed = await Promise.allSettled([load(), load()]);
  assert.deepEqual(failed.map((r) => r.status === "rejected" && r.reason), [offline, offline]);
  assert.equal(loads, 1);
  assert.equal(await load(), "ok");
  assert.equal(loads, 2);
});
