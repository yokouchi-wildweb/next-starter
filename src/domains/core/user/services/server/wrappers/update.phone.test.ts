// src/domains/core/user/services/server/wrappers/update.phone.test.ts
//
// 管理者の更新が電話番号を利用者の行だけに書くことの検査(DB・提供元なし。行の土台・節目・重複の確かめ・受け口の項目は偽物)。
// - 番号の変更・消去は受け口 userProviderAccount の操作を 1 つも呼ばない。行を書き、節目 attributesChanged に phoneNumber を出す
// - 使われている番号は、同じ保存でメールも変えていても、提供元に書く前に 409(行も書かない)
// - ロールは書かない(今と違う値は 400、変えるのは changeRole だけ)
// - メールの変更は今まで通り setLoginEmail → 節目の TX で settle
// 実行: pnpm test src/domains/core/user/services/server/wrappers/update.phone.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import * as realDrizzle from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

const USED = "+819011112222";
const FREE = "+819033334444";
const calls: string[] = [];
const written: Record<string, unknown>[] = [];
const current: Record<string, unknown> = { id: "u1", role: "user", status: "active", isDemo: false, name: "a", email: "a@example.com", phoneNumber: "+819000000000", phoneVerifiedAt: null };

mock.module("@/lib/drizzle", {
  namedExports: { ...realDrizzle, withAfterCommit: async (_tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn({ tx: true }) },
});
mock.module("../userBase", {
  namedExports: {
    baseOptions: { belongsToManyRelations: [] },
    userBase: {
      get: async () => current,
      update: async (_id: string, values: Record<string, unknown>) => {
        calls.push("row");
        written.push(values);
        return { ...current, ...values };
      },
    },
  },
});
mock.module("@/domains/core/user/services/server/lifecycle", {
  namedExports: {
    lifecycleBaseOf: (u: { id: string; isDemo: boolean }) => ({ userId: u.id, isDemo: u.isDemo }),
    runUserLifecycle: async (scene: string, event: { changed: string[] }) => void calls.push(`${scene}:${event.changed.join(",")}`),
  },
});
mock.module("@/domains/core/userProfile/services/server/userProfileService", {
  namedExports: { userProfileService: { upsertProfile: async () => {} } },
});
mock.module("../helpers/emailMatch", { namedExports: { assertEmailFree: async () => {} } });
mock.module("../helpers/nameAvailability", {
  namedExports: {
    resolveUserNameForGuard: () => null,
    withUserNameGuard: async (_input: unknown, write: (tx: unknown) => Promise<unknown>) => write(undefined),
  },
});
mock.module("../helpers/assertPhoneAvailability", {
  namedExports: {
    assertPhoneAvailability: async ({ phoneNumber, excludeUserId }: { phoneNumber: string; excludeUserId?: string }) => {
      calls.push(`check:${phoneNumber}:${excludeUserId}`);
      if (phoneNumber === USED) throw new DomainError("この電話番号は既に使用されています", { status: 409 });
    },
  },
});
// 項目の操作はどれを呼んでも記録に残る
mock.module("../creation/console/providerAccount", {
  namedExports: {
    providerAccountItem: () =>
      new Proxy({}, {
        get: (_target, name) => async () => {
          calls.push(`item.${String(name)}`);
          return { intentId: "i1" };
        },
      }),
  },
});

let update: typeof import("./update").update;
before(async () => {
  ({ update } = await import("./update"));
});
beforeEach(() => {
  calls.length = 0;
  written.length = 0;
});

test("電話番号の変更は行だけに書く(項目の操作を呼ばない)", async () => {
  await update("u1", { phoneNumber: FREE });
  assert.deepEqual(calls, [`check:${FREE}:u1`, "row", "attributesChanged:phoneNumber"]);
  assert.equal(written[0].phoneNumber, FREE);
  assert.ok(written[0].phoneVerifiedAt instanceof Date);
});

test("電話番号を消す時は重複を確かめず、行だけに書く", async () => {
  await update("u1", { phoneNumber: null });
  assert.deepEqual(calls, ["row", "attributesChanged:phoneNumber"]);
  assert.equal(written[0].phoneNumber, null);
  assert.equal(written[0].phoneVerifiedAt, null);
});

test("使われている番号は、メールも変える保存でも提供元に書く前に 409", async () => {
  await assert.rejects(update("u1", { email: "b@example.com", phoneNumber: USED }), (e: { status?: number }) => e.status === 409);
  assert.deepEqual(calls, [`check:${USED}:u1`]);
});

test("メールの変更は提供元に書いてから行を書き、節目の TX で settle する", async () => {
  await update("u1", { email: "b@example.com" });
  assert.deepEqual(calls, ["item.setLoginEmail", "row", "attributesChanged:email", "item.settle"]);
});

test("+810… は +81… にして書く。前に +810… で保存した同じ番号は変更ではなく、確認済みの印を動かさない", async () => {
  await update("u1", { phoneNumber: "+8109033334444" });
  assert.equal(written[0].phoneNumber, FREE);

  calls.length = 0;
  const saved = current.phoneNumber;
  current.phoneNumber = "+8109033334444";
  try {
    await update("u1", { phoneNumber: FREE });
  } finally {
    current.phoneNumber = saved;
  }
  assert.deepEqual(calls, []);
});

test("ロール: 今と違う値は 400 で何も書かない、同じ値は通してロールを書かない", async () => {
  for (const role of ["admin", "", null]) {
    await assert.rejects(update("u1", { name: "b", role } as never), (e: { status?: number }) => e.status === 400);
  }
  assert.deepEqual(calls, []);
  await update("u1", { name: "b", role: "user" } as never);
  assert.deepEqual(calls, ["row", "attributesChanged:name"]);
  assert.deepEqual(written, [{ name: "b" }]);
});
