// 利用者の節目 cleanup の項目 messagingPreferences の検査(messaging の service は偽物)
// - required(失敗したら退会ごと戻す)で、本人の好みの行を同じ取引の中で消す
// - 生成の一覧(user の extensions/userLifecycle.ts)に載っている
// 実行: pnpm test src/domains/core/messaging/plugs/userLifecycle/messagingPreferences.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const deleted: [string, unknown][] = [];
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    deletePreferencesOfUser: async (userId: string, tx: unknown) => {
      deleted.push([userId, tx]);
    },
  },
});

let item: typeof import("./messagingPreferences").item;
before(async () => {
  ({ item } = await import("./messagingPreferences"));
});

test("required で、本人の好みの行を渡された取引で消す", async () => {
  assert.equal(item.required, true);
  const tx = { marker: "tx" };
  await item.cleanup?.tx?.({ userId: "u1", isDemo: false, via: "signup" }, tx as never);
  assert.deepEqual(deleted, [["u1", tx]]);
});

test("生成の一覧に載っている", () => {
  const generated = readFileSync(path.join(process.cwd(), "src/domains/core/user/extensions/userLifecycle.ts"), "utf8");
  assert.match(generated, /messaging\/plugs\/userLifecycle\/messagingPreferences"/);
  assert.match(generated, /plug: userLifecycle_messaging_messagingPreferences \}/);
});
