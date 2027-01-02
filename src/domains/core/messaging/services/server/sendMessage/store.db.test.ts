// src/domains/core/messaging/services/server/sendMessage/store.db.test.ts
// 全員・ロール宛ての利用者の引き(送る store の countUserIds / listUserIds)の実 DB テスト。
// 1 つの取引(repeatable read = 外の commit に数えが揺れない)の中で自分の利用者を書き、store も取引の上に作り、最後に戻す(開発 DB に行を残さない)。
// - 数え: 書く前と後の差 = 自分の利用できる行(削除・利用できない状態・デモは外す)。ロールで絞っても同じ
// - 引き: 自分の id の頭の cursor から引くと、自分の利用できる行だけが id の順に出る
// - 端末の帳簿(findActiveEndpoints・findLiveEndpoints・removeInvalidEndpoints): 切・失効の境目より前の登録・他人の行を外し、境目と同じ時刻は通す。
//   失効の消しは確かめの後に登録し直された行を残す
// DATABASE_URL が無ければ skip。
// 実行: pnpm test --db src/domains/core/messaging/services/server/sendMessage/store.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

describe("全員・ロール宛ての利用者の引き(実 DB、戻す)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("数と引いた id は利用できる利用者の述語のとおり(削除・利用できない状態・デモを外す)", async () => {
    const { db } = await import("@/lib/drizzle");
    const { randomUUID } = await import("node:crypto");
    const { UserTable } = await import("@/domains/core/user/entities/drizzle");
    const { createDrizzleMessageSendStore } = await import("./store");

    await assert.rejects(
      db.transaction(
        async (tx) => {
          const store = createDrizzleMessageSendStore(tx);
          const before = { all: await store.countUserIds({}), admins: await store.countUserIds({ roles: ["admin"] }) };

          // 自分の利用者: id の頭をそろえて一覧の最後に並べる(引きを自分の行だけで確かめる)
          const prefix = `ffffffff-ffff-4fff-bfff-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
          const idOf = (n: number) => `${prefix}${String(n).padStart(4, "0")}`;
          const rows: Partial<typeof UserTable.$inferInsert>[] = [
            {},
            {},
            { role: "admin" },
            { deletedAt: new Date() },
            { status: "inactive" },
            { isDemo: true },
          ];
          await tx.insert(UserTable).values(
            rows.map((over, n) => ({
              id: idOf(n + 1),
              role: "user" as const,
              status: "active" as const,
              ...over,
            })),
          );
          const available = [idOf(1), idOf(2), idOf(3)];

          assert.equal(await store.countUserIds({}), before.all + 3, "利用できる自分の行は 3(削除・利用できない状態・デモは外す)");
          assert.equal(await store.countUserIds({ roles: ["admin"] }), before.admins + 1, "ロールで絞ると admin の 1");

          const listed = await store.listUserIds({}, `${prefix}0000`, 10);
          assert.deepEqual(listed.userIds, available);
          assert.equal(listed.nextCursor, null);
          const admins = await store.listUserIds({ roles: ["admin"] }, `${prefix}0000`, 10);
          assert.deepEqual(admins.userIds, [idOf(3)]);

          throw new Rollback();
        },
        { isolationLevel: "repeatable read" },
      ),
      (error) => error instanceof Rollback,
    );
  });

  test("端末の帳簿: 入で、失効の境目以後に登録された本人の行だけを返し、失効の消しは登録し直された行を残す", async () => {
    const { db } = await import("@/lib/drizzle");
    const { randomUUID } = await import("node:crypto");
    const { eq } = await import("drizzle-orm");
    const { UserTable } = await import("@/domains/core/user/entities/drizzle");
    const { MessageEndpointTable } = await import("../../../entities/drizzle");
    const { createDrizzleMessageSendStore } = await import("./store");

    await assert.rejects(
      db.transaction(async (tx) => {
        const store = createDrizzleMessageSendStore(tx);
        const channel = `test-${randomUUID()}`;
        const boundary = new Date("2026-12-01T00:00:00.500Z");
        const at = (ms: number) => new Date(boundary.getTime() + ms);
        const [bounded, free] = [randomUUID(), randomUUID()];
        await tx.insert(UserTable).values([
          { id: bounded, role: "user" as const, status: "active" as const, sessionsInvalidatedAt: boundary },
          { id: free, role: "user" as const, status: "active" as const },
        ]);
        const row = (user_id: string, address: string, registered_at: Date, is_active = true) => ({ user_id, channel, address, registered_at, is_active });
        await tx.insert(MessageEndpointTable).values([
          row(bounded, "before", at(-1)), // 同じ秒の中の前
          row(bounded, "same", at(0)),
          { ...row(bounded, "after", at(1)), kind: "web", subscription_keys: { auth: "a" } },
          row(bounded, "off", at(1), false),
          row(free, "free", at(-1000)),
        ]);

        const active = await store.findActiveEndpoints(channel, [bounded, free]);
        assert.deepEqual(active.map((entry) => entry.address).sort(), ["after", "free", "same"]);

        const all = ["before", "same", "after", "off"].map((address) => ({ userId: bounded, address }));
        const live = await store.findLiveEndpoints(channel, all);
        assert.deepEqual(live.map((entry) => entry.address).sort(), ["after", "same"]);
        assert.deepEqual(live.find((entry) => entry.address === "after"), { userId: bounded, address: "after", kind: "web", keys: { auth: "a" } });
        // 他人の行は返さない
        assert.deepEqual(await store.findLiveEndpoints(channel, [{ userId: bounded, address: "free" }]), []);

        // same までに確かめた: 後に登録し直された after と、持ち主の違う free は残る
        await store.removeInvalidEndpoints(
          channel,
          ["same", "after", "free"].map((address) => ({ userId: bounded, address })),
          at(0),
        );
        const left = await tx.select({ address: MessageEndpointTable.address }).from(MessageEndpointTable).where(eq(MessageEndpointTable.channel, channel));
        assert.deepEqual(left.map((entry) => entry.address).sort(), ["after", "before", "free", "off"]);

        throw new Rollback();
      }),
      (error) => error instanceof Rollback,
    );
  });
});
