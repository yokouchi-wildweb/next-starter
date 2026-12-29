// src/domains/core/messaging/services/server/sendMessage/sendInTx.db.test.ts
// 送る口の tx の道(D250)の実 DB テスト: 呼び手の取引に送信と配達の行を書き、取引が戻れば何も残らない。
// - 取引の中: 送信は processing、配達は queued(next_attempt_at あり)か展開で止めた suppressed で取引から読める。口の中では送らない
// - 取引を戻した後: 大域の db から送信も配達も読めない
// - 入口の合図(D252): 入口の中なら送信の kick を 1 つ積み、入口の後に出す(戻った送信は進められず記録して終わる、投げない)。入口の外は積まない
// 取引は最後に必ず戻す(開発 DB に行を残さない。確定しないので掃き出しの cron も拾わない)。DATABASE_URL が無ければ skip。
// 実行: pnpm test --db src/domains/core/messaging/services/server/sendMessage/sendInTx.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

describe("送る口の tx の道(実 DB、戻す)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("取引の中に送信 processing と配達 queued を書き、戻すと何も残らない", async () => {
    const { db } = await import("@/lib/drizzle");
    const { randomUUID } = await import("node:crypto");
    const { eq } = await import("drizzle-orm");
    const { UserTable } = await import("@/domains/core/user/entities/drizzle");
    const { MessageDeliveryTable, MessageDispatchTable } = await import("../../../entities/drizzle");
    const { message } = await import("@/domains/core/user/plugs/messages/registrationComplete");
    const { sendMessage } = await import("./index");

    const userId = randomUUID();
    let dispatchId: string | null = null;
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.insert(UserTable).values({ id: userId, role: "user", status: "active", email: `tx-${userId}@example.test`, name: "tx の道" });
        const result = await sendMessage(message, {
          recipient: { userId },
          vars: { displayName: "tx の道", serviceNameShort: "テスト", siteUrl: "https://example.test" },
          isTest: true,
          tx,
        });
        assert.equal(result.status, "processing");
        dispatchId = result.dispatchId;
        assert.ok(dispatchId);
        const [dispatch] = await tx.select().from(MessageDispatchTable).where(eq(MessageDispatchTable.id, dispatchId));
        assert.equal(dispatch.status, "processing");
        const deliveries = await tx.select().from(MessageDeliveryTable).where(eq(MessageDeliveryTable.dispatch_id, dispatchId));
        assert.ok(deliveries.length > 0);
        // 口の中では送らない: 置いた行(queued、next_attempt_at あり)か展開で止めた行(送信チャンネルが切・宛先なし = suppressed)だけ
        assert.ok(
          deliveries.every((row) => (row.status === "queued" && row.next_attempt_at !== null) || row.status === "suppressed"),
          `口の中では送らない: ${deliveries.map((row) => `${row.status}/${row.reason}`).join(", ")}`,
        );
        throw new Rollback();
      }),
      (error) => error instanceof Rollback,
    );
    const dispatches = await db.select().from(MessageDispatchTable).where(eq(MessageDispatchTable.id, dispatchId!));
    const deliveries = await db.select().from(MessageDeliveryTable).where(eq(MessageDeliveryTable.dispatch_id, dispatchId!));
    assert.deepEqual([dispatches.length, deliveries.length], [0, 0]);
  });

  test("入口の合図: 入口の中の tx の送信は kick を積み、入口の後に出す(戻った送信は記録して終わる)", async () => {
    const { db, runWithEntryKicks } = await import("@/lib/drizzle");
    const { randomUUID } = await import("node:crypto");
    const { UserTable } = await import("@/domains/core/user/entities/drizzle");
    const { message } = await import("@/domains/core/user/plugs/messages/registrationComplete");
    const { sendMessage } = await import("./index");

    const warnings: string[] = [];
    const original = console.warn;
    console.warn = (line: string) => void warnings.push(String(line));
    try {
      const userId = randomUUID();
      await runWithEntryKicks(async () => {
        await assert.rejects(
          db.transaction(async (tx) => {
            await tx.insert(UserTable).values({ id: userId, role: "user", status: "active", email: `kick-${userId}@example.test`, name: "合図" });
            await sendMessage(message, {
              recipient: { userId },
              vars: { displayName: "合図", serviceNameShort: "テスト", siteUrl: "https://example.test" },
              isTest: true,
              tx,
            });
            throw new Rollback();
          }),
          (error) => error instanceof Rollback,
        );
        assert.equal(warnings.filter((w) => w.includes("send kick skipped")).length, 0, "入口の途中では出さない");
      });
    } finally {
      console.warn = original;
    }
    // 要求の外(after が投げる)なのでその場で進め、戻った送信は見つからず記録だけ
    assert.equal(warnings.filter((w) => w.includes("send kick skipped")).length, 1);
  });
});
