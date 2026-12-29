// src/domains/core/wallet/services/server/scenes/balanceChanged.db.test.ts
// 場面『残高の変更』の実 DB テスト: 項目は生成の一覧の差し替えで足す(上流の項目は 0)。
// - 単件(adjustBalance)・一括(bulkAdjustByUsers)で 1 回ずつ起き、出来事の並び・額・前後の残高が合う。項目の tx は呼び手の tx
// - required の項目が投げれば調整ごと戻る / 任意の項目の失敗は調整を戻さない
// 開発 DB に一時のユーザー 2 人(表示名なし)を作り、終了時にユーザー(財布・ロットは cascade)と履歴を消す。監査の行は残る。
// DATABASE_URL が無ければ全件 skip。実行: pnpm test --db src/domains/core/wallet/services/server/scenes/balanceChanged.db.test.ts

import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { WalletBalanceChangedEvent, WalletBalanceChangedItem } from "@/domains/core/wallet/types/balanceChanged";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

const WALLET = "regular_coin" as const;
const list: { domain: string | null; name: string; requires: readonly string[]; plug: WalletBalanceChangedItem }[] = [];
mock.module("@/domains/core/wallet/extensions/walletBalanceChanged", { namedExports: { walletBalanceChanged: list } });

const seen: { event: WalletBalanceChangedEvent; hasTx: boolean }[] = [];
const recorder = (required: boolean, fail = false): WalletBalanceChangedItem => ({
  required,
  tx: async (event, tx) => {
    seen.push({ event, hasTx: typeof (tx as { execute?: unknown }).execute === "function" });
    if (fail) throw new Error("item failed");
  },
});
const setItems = (...items: WalletBalanceChangedItem[]) => {
  list.length = 0;
  items.forEach((plug, i) => list.push({ domain: null, name: `item${i}`, requires: [], plug }));
};

let adjust: typeof import("../wrappers/adjustBalance").adjustBalance;
let bulk: typeof import("../wrappers/bulkAdjustByUsers").bulkAdjustByUsers;
let asSystem: <T>(fn: () => Promise<T>) => Promise<T>;
let inTx: <T>(fn: (tx: never) => Promise<T>) => Promise<T>;
let userIds: string[] = [];
let balanceOf: (userId: string) => Promise<number>;
let cleanup: () => Promise<void>;

describe("場面『残高の変更』(実 DB)", { skip }, () => {
  before(async () => {
    adjust = (await import("../wrappers/adjustBalance")).adjustBalance;
    bulk = (await import("../wrappers/bulkAdjustByUsers")).bulkAdjustByUsers;
    const { runAsSystem } = await import("@/lib/audit/server");
    asSystem = (fn) => runAsSystem(fn);
    const { db } = await import("@/lib/drizzle");
    inTx = (fn) => db.transaction((tx) => fn(tx as never));
    const { eq, and, inArray } = await import("drizzle-orm");
    const { UserTable } = await import("@/domains/core/user/entities/drizzle");
    const { WalletTable } = await import("@/domains/core/wallet/entities/drizzle");
    const { WalletHistoryTable } = await import("@/domains/core/walletHistory/entities/drizzle");
    const rows = await db
      .insert(UserTable)
      .values([{ role: "user", status: "active" }, { role: "user", status: "active" }])
      .returning({ id: UserTable.id });
    userIds = rows.map((r) => r.id);
    balanceOf = async (userId) =>
      (await db.select().from(WalletTable).where(and(eq(WalletTable.user_id, userId), eq(WalletTable.type, WALLET))))[0]?.balance ?? 0;
    cleanup = async () => {
      await db.delete(WalletHistoryTable).where(inArray(WalletHistoryTable.user_id, userIds));
      await db.delete(UserTable).where(inArray(UserTable.id, userIds));
      await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
    };
  });
  after(async () => {
    if (cleanup) await cleanup();
  });
  beforeEach(() => {
    seen.length = 0;
    setItems();
  });

  test("単件: 1 回起き、1 件の並びで前後の残高と額、項目は tx を受ける", async () => {
    setItems(recorder(true));
    const before = await balanceOf(userIds[0]);
    await asSystem(() => adjust({ userId: userIds[0], walletType: WALLET, changeMethod: "INCREMENT", amount: 30, sourceType: "admin_action", reason: "scene" }));
    assert.equal(seen.length, 1);
    const { event, hasTx } = seen[0];
    assert.equal(hasTx, true);
    assert.deepEqual(
      [event.walletType, event.changeMethod, event.amount, event.sourceType, event.reason, event.changes.length],
      [WALLET, "INCREMENT", 30, "admin_action", "scene", 1],
    );
    assert.deepEqual([event.changes[0].userId, event.changes[0].balanceBefore, event.changes[0].balanceAfter], [userIds[0], before, before + 30]);
  });

  test("一括: 変わった全員の並びで 1 回", async () => {
    setItems(recorder(true));
    const befores = await Promise.all(userIds.map(balanceOf));
    await asSystem(() =>
      inTx((tx) => bulk(tx, userIds, { walletType: WALLET, changeMethod: "INCREMENT", amount: 5, sourceType: "admin_action", reason: "scene bulk" })),
    );
    assert.equal(seen.length, 1);
    const changes = [...seen[0].event.changes].sort((a, b) => userIds.indexOf(a.userId) - userIds.indexOf(b.userId));
    assert.deepEqual(
      changes.map((c) => [c.userId, c.balanceBefore, c.balanceAfter]),
      userIds.map((id, i) => [id, befores[i], befores[i] + 5]),
    );
  });

  test("required の項目が投げれば調整ごと戻る / 任意の項目の失敗は戻さない", async () => {
    const before = await balanceOf(userIds[1]);
    setItems(recorder(true, true));
    await assert.rejects(
      asSystem(() => adjust({ userId: userIds[1], walletType: WALLET, changeMethod: "INCREMENT", amount: 7, sourceType: "admin_action", reason: "scene" })),
      /item failed/,
    );
    assert.equal(await balanceOf(userIds[1]), before);

    setItems(recorder(false, true));
    await asSystem(() => adjust({ userId: userIds[1], walletType: WALLET, changeMethod: "INCREMENT", amount: 7, sourceType: "admin_action", reason: "scene" }));
    assert.equal(await balanceOf(userIds[1]), before + 7);
  });
});
