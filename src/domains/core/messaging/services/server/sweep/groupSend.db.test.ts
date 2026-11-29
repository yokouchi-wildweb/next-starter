// src/domains/core/messaging/services/server/sweep/groupSend.db.test.ts
// グループ宛ての送信の固定(D58)の実 DB テスト。本物の送る口・掃き出しの store・userGroup の評価の口(門は開に差し替え)で、
// 送信は「続きを送る」(continueDispatch = その送信だけ)で進める(開発 DB の他の送信には触れない)。
// 各試しが自分の取引の中で行(利用者・グループ・送信)を書き、最後に戻す(開発 DB に行を残さない)。送る store・掃き出しの store・評価の口は取引の上に作る。
// 試しを関心ごとに分けるのは、時間が DB の往復の数で決まるため(遠い DB では 1 往復 0.3 秒ほど。1 本に詰めると上限の 60 秒に近づく)。
// DATABASE_URL が無ければ skip。表が無ければ失敗する(先に pnpm db:push: message_dispatch_recipients)。
// - 最初の 1 回で一員を 1 文で一覧へ書く(配達なし)。利用できない利用者・送り始めより後の登録は入らない
// - 書いた後でグループが変わっても宛先は変わらない(一覧の段は束ごとに再開)
// - 送り始め: 人数の上限は 409 で送信を作らない。固定の時に門が閉・人数の上限なら送信を cancelled + cancelReason
// - 全員・ロールの送り始めの線: その時刻より後に登録した利用者を引かない
// 実行: pnpm test --db src/domains/core/messaging/services/server/sweep/groupSend.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

type Tx = Parameters<Parameters<(typeof import("@/lib/drizzle"))["db"]["transaction"]>[0]>[0];

/** 1 つの取引の中で利用者・グループ・送る部品を作り、試しを走らせて戻す */
async function withGroupSend(body: (ctx: Awaited<ReturnType<typeof setUp>>) => Promise<void>): Promise<void> {
  const { db } = await import("@/lib/drizzle");
  await assert.rejects(
    db.transaction(async (tx) => {
      await body(await setUp(tx));
      throw new Rollback();
    }),
    (error) => error instanceof Rollback,
  );
}

/**
 * 利用者 a・b・c(利用できる)・inactive(利用できない状態)・later(送り始めより後の登録)を 1 回で書き、
 * 静的グループ(a・b・inactive・later)と、取引の上の送る store・掃き出しの store・評価の口で送る部品を組む。
 * 利用者の id は頭をそろえて一覧の最後に並べる(線の検査を keyset の位置で確かめる)
 */
async function setUp(tx: Tx) {
  const { eq } = await import("drizzle-orm");
  const { z } = await import("zod");
  const { defineMessage } = await import("@/lib/messaging");
  const { DomainError } = await import("@/lib/errors");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const G = await import("@/domains/core/userGroup/entities/drizzle");
  const { userGroupCriteria } = await import("@/domains/core/userGroup/extensions/userGroupCriteria");
  const criteria = Object.fromEntries(userGroupCriteria.map((entry) => [entry.plug.key, entry.plug]));
  const { userGroupConfigDef } = await import("@/domains/core/userGroup/config");
  const { createUserGroupEvaluator } = await import("@/domains/core/userGroup/services/server/evaluation/evaluator");
  const { MessageDispatchTable } = await import("../../../entities/drizzle");
  const { MessageDeliveryTable } = await import("../../../entities/drizzle");
  const { MessageDispatchRecipientTable } = await import("../../../entities/drizzle");
  const { MESSAGE_EXPAND_DONE } = await import("../../../constants/domain");
  const { sendMessageDeps } = await import("../sendMessage");
  const { createDrizzleMessageSendStore } = await import("../sendMessage/store");
  const { createMessageSender } = await import("../sendMessage/sender");
  const { TEST_CATEGORIES, TEST_LAYOUTS, createTestChannel } = await import("../sendMessage/testHelpers");
  const { createDrizzleMessageSweepStore } = await import("./store");
  const { continueDispatch } = await import("./sweep");
  const { randomUUID } = await import("node:crypto");

  const code = (error: unknown, status: number) => error instanceof DomainError && error.status === status;
  const stamp = `msg-group-${Date.now()}`;
  const HOUR = 3_600_000;

  const prefix = `ffffffff-ffff-4fff-bfff-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const idOf = (n: number) => `${prefix}${String(n).padStart(4, "0")}`;
  const rows: Partial<typeof UserTable.$inferInsert>[] = [{}, {}, {}, { status: "inactive" }, { createdAt: new Date(Date.now() + HOUR) }];
  await tx.insert(UserTable).values(
    rows.map((over, i) => ({
      id: idOf(i + 1),
      providerType: "local" as const,
      providerUid: `${stamp}-${i + 1}`,
      role: "user" as const,
      status: "active" as const,
      name: `${stamp}-${i + 1}`,
      createdAt: new Date(Date.now() - HOUR),
      ...over,
    })),
  );
  const [a, b, c, inactive, later] = [idOf(1), idOf(2), idOf(3), idOf(4), idOf(5)];

  const [group] = await tx.insert(G.UserGroupTable).values({ name: `${stamp}-g`, kind: "static" }).returning();
  await tx.insert(G.UserGroupMemberTable).values([a, b, inactive, later].map((user_id) => ({ group_id: group!.id, user_id })));

  // 連絡の部品: 取引の上の store、テストの送信チャンネル(宛先 = 利用者 id)、門は開に差し替えた評価の口
  const notice = defineMessage({
    key: `test.groupSend`,
    label: "グループ宛てのテスト",
    category: "news",
    vars: z.object({ item: z.string() }),
    varNames: { item: { alias: "品名", description: "テストの品名" } },
    layout: "card", values: { title: "{{item}}" },
  });
  const channel = createTestChannel("test");
  channel.resolveAddresses = async (ids) => ids.map((userId) => ({ userId, address: userId }));
  const state = { groupsOpen: true, memberLimit: 100 };
  const evaluator = () =>
    createUserGroupEvaluator({
      db: tx,
      criteria,
      config: userGroupConfigDef.compose({ memberLimit: state.memberLimit }),
      gateEnabled: () => true,
      now: () => new Date(),
    });
  const sendStore = createDrizzleMessageSendStore(tx);
  const deps = {
    ...sendMessageDeps,
    store: sendStore,
    channels: { test: channel },
    categories: TEST_CATEGORIES,
    // テストのレイアウト(card)も並べる(本物の受け口に重ねる)
    layouts: { ...sendMessageDeps.layouts, ...TEST_LAYOUTS },
    registry: { [notice.key]: { key: notice.key, definition: async () => ({ message: notice }) } },
    adminOverrides: undefined,
    templates: undefined,
    eventTypes: undefined,
    config: { ...sendMessageDeps.config, expandChunkSize: 1 },
    groups: {
      enabled: () => state.groupsOpen,
      sendTarget: (groupId: string) => evaluator().sendTarget(groupId),
      memberWhere: (groupId: string, options: { version: number | null }) => evaluator().memberWhere(groupId, options),
    },
    sweepStore: createDrizzleMessageSweepStore(tx),
    newToken: () => randomUUID(),
  };
  const sender = createMessageSender(deps);
  const send = async () =>
    (await sender.sendMessageToMany(notice, { target: { type: "group", groupId: group!.id }, vars: { item: "x" } })).dispatchId!;
  const dispatchOf = async (id: string) => (await tx.select().from(MessageDispatchTable).where(eq(MessageDispatchTable.id, id)))[0]!;
  const listed = async (id: string) =>
    (await tx.select({ id: MessageDispatchRecipientTable.user_id }).from(MessageDispatchRecipientTable).where(eq(MessageDispatchRecipientTable.dispatch_id, id)))
      .map((row) => row.id)
      .sort();
  const delivered = async (id: string) =>
    (await tx.select({ id: MessageDeliveryTable.user_id }).from(MessageDeliveryTable).where(eq(MessageDeliveryTable.dispatch_id, id)))
      .map((row) => row.id!)
      .sort();
  const continueSend = (id: string) => continueDispatch(deps, id);
  return {
    tx, eq, G, MESSAGE_EXPAND_DONE, code, prefix, group: group!, a, b, c, later,
    state, sendStore, send, continueSend, dispatchOf, listed, delivered,
  };
}

describe("グループ宛ての送信の固定(実 DB、戻す)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("一覧へ 1 文で書き、一覧だけから送る(書いた後でグループが変わっても宛先は変わらない)", async () => {
    await withGroupSend(async ({ tx, eq, G, MESSAGE_EXPAND_DONE, group, a, b, c, send, continueSend, dispatchOf, listed, delivered }) => {
      // 1 回目で一覧へ書く(配達なし)。inactive は利用できない、later は送り始めより後の登録
      const first = await send();
      assert.equal((await dispatchOf(first)).expand_cursor, null);
      await continueSend(first);
      assert.deepEqual(await listed(first), [a, b].sort());
      assert.deepEqual(await delivered(first), []);
      assert.equal((await dispatchOf(first)).expand_cursor, "l:");

      // 書いた後でグループが変わっても宛先は変わらない(束 1 人ずつ再開)
      await tx.delete(G.UserGroupMemberTable).where(eq(G.UserGroupMemberTable.user_id, b));
      await tx.insert(G.UserGroupMemberTable).values({ group_id: group.id, user_id: c });
      await continueSend(first);
      assert.equal((await dispatchOf(first)).expand_cursor, `l:${[a, b].sort()[0]}`);
      for (let i = 0; i < 4 && (await dispatchOf(first)).status === "processing"; i += 1) await continueSend(first);
      const done = await dispatchOf(first);
      assert.equal(done.expand_cursor, MESSAGE_EXPAND_DONE);
      assert.deepEqual(await delivered(first), [a, b].sort());
      assert.equal(done.recipient_count, 2);
      assert.equal(done.status, "completed");
    });
  });

  test("送り始めの人数の上限は 409、固定の時に上限を超えた・門が閉なら cancelled + cancelReason", async () => {
    await withGroupSend(async ({ MESSAGE_EXPAND_DONE, code, state, send, continueSend, dispatchOf, listed, delivered }) => {
      // 送り始めの人数の上限は 409(送信を作らない)
      state.memberLimit = 1;
      await assert.rejects(send(), (error) => code(error, 409));
      // 固定の時に上限を超えた・門が閉 → cancelled + cancelReason(配達・一覧なし)
      state.memberLimit = 100;
      const overAtFreeze = await send();
      state.memberLimit = 1;
      await continueSend(overAtFreeze);
      state.memberLimit = 100;
      const closedAtFreeze = await send();
      state.groupsOpen = false;
      await continueSend(closedAtFreeze).catch(() => null);
      state.groupsOpen = true;
      for (const [id, reason] of [
        [overAtFreeze, /上限/],
        [closedAtFreeze, /閉じています/],
      ] as const) {
        const row = await dispatchOf(id);
        assert.equal(row.status, "cancelled");
        assert.equal(row.expand_cursor, MESSAGE_EXPAND_DONE);
        assert.match(String((row.metadata as { cancelReason?: string } | null)?.cancelReason), reason);
        assert.deepEqual(await listed(id), []);
        assert.deepEqual(await delivered(id), []);
      }
    });
  });

  test("全員・ロールの送り始めの線: 線より後の登録は引かない", async () => {
    await withGroupSend(async ({ prefix, a, b, c, later, sendStore }) => {
      // later は線より後の登録なので引かない(一覧の最後に並ぶ id の位置から)
      const cursor = `${prefix}0000`;
      const withoutLine = await sendStore.listUserIds({}, cursor, 10);
      assert.ok(withoutLine.userIds.includes(later));
      const withLine = await sendStore.listUserIds({ createdBefore: new Date() }, cursor, 10);
      assert.deepEqual(withLine.userIds, [a, b, c].sort());
    });
  });
});
