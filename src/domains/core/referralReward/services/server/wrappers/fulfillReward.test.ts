// src/domains/core/referralReward/services/server/wrappers/fulfillReward.test.ts
//
// 紹介の報酬の受け取り手の確かめ(D390、DB なし): 付けない相手(退会・削除・永久追放)は skipped の行に理由を残し、
// ハンドラーを呼ばない(付与も知らせも無い)。skipped の行は二度と付けない。付けてよい相手は今どおりハンドラーを呼ぶ。
// user の読み・定義・ハンドラーは偽物、TX は書いた値を覚える偽物
// 実行: pnpm test src/domains/core/referralReward/services/server/wrappers/fulfillReward.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

let block: string | null = null;
let handlerCalls = 0;

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { grantBlockOf: async () => block } },
});
mock.module("../../../utils/rewardDefinitionLookup", {
  namedExports: { getRewardDefinition: () => ({ recipientRole: "inviter" }) },
});
mock.module("../rewardHandlerRegistry", {
  namedExports: {
    getRewardHandler: () => async () => {
      handlerCalls += 1;
      return { amount: 100 };
    },
  },
});
mock.module("@/lib/userDirty/server", { namedExports: { markUserDirty: () => {} } });

/** 既存の行と書いた値を覚える TX の偽物(select → existing、insert / update → 書いた値を返す) */
function fakeTx(existing: Record<string, unknown>[]) {
  const writes: Array<{ kind: "insert" | "update"; values: Record<string, unknown> }> = [];
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => existing }) }) }),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        writes.push({ kind: "insert", values });
        return { returning: async () => [{ id: "r-new", ...values }] };
      },
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        writes.push({ kind: "update", values });
        return { where: () => ({ returning: async () => [{ ...existing[0], ...values }] }) };
      },
    }),
  };
  return { tx: tx as never, writes };
}

const referral = { id: "ref-1", inviter_user_id: "inviter-1", invitee_user_id: "invitee-1" } as never;

let fulfillReward: typeof import("./fulfillReward").fulfillReward;
before(async () => {
  ({ fulfillReward } = await import("./fulfillReward"));
});
beforeEach(() => {
  block = null;
  handlerCalls = 0;
});

test("付けない相手: skipped の行に理由を残し、ハンドラーを呼ばない", async () => {
  block = "withdrawn";
  const { tx, writes } = fakeTx([]);
  const result = await fulfillReward("first_purchase", referral, undefined, tx);
  assert.equal(result.success, false);
  assert.equal(result.success === false && result.reason, "recipient_blocked");
  assert.equal(handlerCalls, 0);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].kind, "insert");
  assert.equal(writes[0].values.status, "skipped");
  assert.deepEqual(writes[0].values.metadata, { skipReason: "withdrawn" });
  assert.equal(writes[0].values.recipient_user_id, "inviter-1");
});

test("付けない相手の pending の行(ハンドラーが後から足された)は skipped に書き換える", async () => {
  block = "banned";
  const { tx, writes } = fakeTx([{ id: "r-1", status: "pending" }]);
  const result = await fulfillReward("first_purchase", referral, undefined, tx);
  assert.equal(result.success === false && result.reason, "recipient_blocked");
  assert.equal(handlerCalls, 0);
  assert.deepEqual(writes.map((w) => [w.kind, w.values.status]), [["update", "skipped"]]);
});

test("skipped の行は相手が戻っても二度と付けない(付け直しの仕組みは無い)", async () => {
  block = null;
  const { tx, writes } = fakeTx([{ id: "r-1", status: "skipped" }]);
  const result = await fulfillReward("first_purchase", referral, undefined, tx);
  assert.equal(result.success === false && result.reason, "already_skipped");
  assert.equal(handlerCalls, 0);
  assert.equal(writes.length, 0);
});

test("付けてよい相手: 今どおりハンドラーを呼び fulfilled の行を作る", async () => {
  const { tx, writes } = fakeTx([]);
  const result = await fulfillReward("first_purchase", referral, undefined, tx);
  assert.equal(result.success, true);
  assert.equal(handlerCalls, 1);
  assert.equal(writes[0].values.status, "fulfilled");
});
