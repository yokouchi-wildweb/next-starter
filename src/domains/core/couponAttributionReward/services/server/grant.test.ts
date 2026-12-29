// src/domains/core/couponAttributionReward/services/server/grant.test.ts
//
// クーポンの発行者への報酬の受け取り手の確かめ(D390、DB なし): 付けない相手(退会・削除・永久追放)は台帳の行を skipped に
// して理由を failure_reason に残し、ウォレットに付けない。skipped の行は grant でも retry でも二度と付けない。
// 付けてよい相手は今どおり付ける。user の読み・ウォレットは偽物、TX は書いた値を覚える偽物
// 実行: pnpm test src/domains/core/couponAttributionReward/services/server/grant.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import * as realDrizzle from "@/lib/drizzle";

let block: string | null = null;
let walletCalls = 0;

mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { grantBlockOf: async () => block } },
});
mock.module("@/domains/core/wallet/services/server/walletService", {
  namedExports: {
    walletService: {
      adjustBalance: async () => {
        walletCalls += 1;
        return { history: { id: "wh-1" } };
      },
    },
  },
});
mock.module("@/lib/userDirty/server", { namedExports: { markUserDirty: () => {} } });
mock.module("@/lib/drizzle", {
  namedExports: {
    ...realDrizzle,
    runWithTransaction: async (tx: unknown, fn: (trx: unknown) => Promise<unknown>) => fn(tx),
    runInSavepoint: async (trx: unknown, fn: (savepoint: unknown) => Promise<unknown>) => fn(trx),
  },
});

/** 台帳の 1 行と書いた値を覚える TX の偽物 */
function fakeTx(row: Record<string, unknown>) {
  const updates: Record<string, unknown>[] = [];
  const tx = {
    insert: () => ({ values: () => ({ onConflictDoNothing: async () => {} }) }),
    select: () => ({ from: () => ({ where: () => ({ for: async () => [row] }) }) }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        updates.push(values);
        Object.assign(row, values);
        return { where: () => ({ returning: async () => [{ ...row }] }) };
      },
    }),
  };
  return { tx: tx as never, updates };
}

const pendingRow = () => ({ id: "car-1", status: "pending", recipient_user_id: "issuer-1", coupon_id: "c-1", coupon_history_id: "ch-1", wallet_type: "regular_coin", amount: 50 });
const params = {
  coupon: { id: "c-1", attribution_user_id: "issuer-1" },
  couponHistory: { id: "ch-1", redeemer_user_id: "buyer-1" },
  amount: 50,
  walletType: "regular_coin",
} as never;

let grantAttributionReward: typeof import("./grant").grantAttributionReward;
let retryAttributionReward: typeof import("./grant").retryAttributionReward;
before(async () => {
  ({ grantAttributionReward, retryAttributionReward } = await import("./grant"));
});
beforeEach(() => {
  block = null;
  walletCalls = 0;
});

test("付けない相手: 行を skipped にして理由を failure_reason に残し、ウォレットに付けない", async () => {
  block = "deleted";
  const { tx, updates } = fakeTx(pendingRow());
  const result = await grantAttributionReward(params, tx);
  assert.equal(result.status, "skipped");
  assert.equal(result.status === "skipped" && result.reason, "recipient_blocked");
  assert.equal(walletCalls, 0);
  assert.deepEqual(updates.map((u) => [u.status, u.failure_reason]), [["skipped", "deleted"]]);
});

test("skipped の行は相手が戻っても grant で付けず、retry は断る", async () => {
  const skippedRow = { ...pendingRow(), status: "skipped", failure_reason: "withdrawn" };
  const first = fakeTx({ ...skippedRow });
  const result = await grantAttributionReward(params, first.tx);
  assert.equal(result.status === "skipped" && result.reason, "recipient_blocked");
  assert.equal(walletCalls, 0);
  assert.equal(first.updates.length, 0);
  const second = fakeTx({ ...skippedRow });
  await assert.rejects(retryAttributionReward("car-1", second.tx), /再付与できません/);
  assert.equal(walletCalls, 0);
});

test("付けてよい相手: 今どおりウォレットに付けて fulfilled", async () => {
  const { tx } = fakeTx(pendingRow());
  const result = await grantAttributionReward(params, tx);
  assert.equal(result.status, "fulfilled");
  assert.equal(walletCalls, 1);
});
