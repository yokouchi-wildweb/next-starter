// src/domains/core/user/services/server/phoneNumber/phoneNumberEnd.db.test.ts
// 退会・削除で電話番号が空くこと、凍結された人の番号が残ること、過去の行を空ける道具、2 つの形の番号が当たることの実 DB テスト。
// 開発 DB に一時の利用者(身元なし)を作り、終了時に消す。道具の中身は自分の利用者だけに絞って呼ぶ。監査の行は残る。DATABASE_URL が無ければ skip。
// 番号は乱数で作った使われない形(+81 の後が 2 から始まる 13 桁)
// 実行: pnpm test --db src/domains/core/user/services/server/phoneNumber/phoneNumberEnd.db.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import type { UserStatus } from "@/domains/core/user/types";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const userIds: string[] = [];

async function load() {
  const { db, withAfterCommit } = await import("@/lib/drizzle");
  const { eq, inArray } = await import("drizzle-orm");
  const { UserTable, UserStatusHistoryTable } = await import("@/domains/core/user/entities/drizzle");
  const { AuditLogTable } = await import("@/domains/core/auditLog/entities/drizzle");
  const { runAsSystem } = await import("@/lib/audit/server");
  const { userService } = await import("@/domains/core/user/services/server/userService");
  const { withdraw } = await import("@/domains/core/accountLifecycle/services/server/withdraw");
  const { updatePhoneVerified } = await import("../phoneVerification");
  const { assertPhoneAvailability } = await import("../helpers/assertPhoneAvailability");
  const { freeEndedPhoneNumbers } = await import("./freeEndedPhoneNumbers");
  return {
    db, withAfterCommit, eq, inArray, UserTable, UserStatusHistoryTable, AuditLogTable, runAsSystem, userService, withdraw,
    updatePhoneVerified, assertPhoneAvailability, freeEndedPhoneNumbers,
  };
}
let m: Awaited<ReturnType<typeof load>>;

const newDigits = () => `2${String(randomInt(0, 1_000_000_000_000)).padStart(12, "0")}`;
const newNumber = () => `+81${newDigits()}`;
const nameOf = (id: string) => `pe-${id.slice(0, 8)}`;
const emailOf = (id: string) => `phone-end-${id}@example.com`;
const isConflict = (error: { status?: number }) => error.status === 409;

async function makeUser(phoneNumber: string | null, values: { status?: UserStatus; deletedAt?: Date } = {}): Promise<string> {
  const id = randomUUID();
  userIds.push(id);
  await m.db.insert(m.UserTable).values({
    id, role: "user", status: "active", name: nameOf(id), email: emailOf(id), phoneNumber, phoneVerifiedAt: phoneNumber ? new Date() : null, ...values,
  });
  return id;
}
async function phoneOf(id: string) {
  const [row] = await m.db
    .select({ status: m.UserTable.status, phoneNumber: m.UserTable.phoneNumber, phoneVerifiedAt: m.UserTable.phoneVerifiedAt })
    .from(m.UserTable)
    .where(m.eq(m.UserTable.id, id));
  return { status: row.status, number: row.phoneNumber, verified: row.phoneVerifiedAt !== null };
}
const change = (userId: string, newStatus: UserStatus) => m.runAsSystem(() => m.userService.changeStatus({ userId, newStatus }));
const confirm = (userId: string, phoneNumber: string) => m.runAsSystem(() => m.updatePhoneVerified({ userId, phoneNumber }));

// 試しごとに自分の利用者と番号だけを使うので、並べて走らせる
describe("退会・削除と電話番号(実 DB)", { skip, concurrency: 4 }, () => {
  before(async () => {
    m = await load();
  });
  after(async () => {
    if (userIds.length > 0) await m.db.delete(m.UserTable).where(m.inArray(m.UserTable.id, userIds));
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  const ways: Array<[string, (userId: string) => Promise<unknown>]> = [
    ["本人の退会", (userId) => m.withdraw(userId)],
    ["管理者の論理削除", (userId) => m.userService.softDelete({ userId })],
    ["管理者の状態の変更", (userId) => m.userService.changeStatus({ userId, newStatus: "withdrawn" })],
  ];
  for (const [label, run] of ways) {
    test(`${label}: 番号と印が消え、ほかの人がその番号を確かめて使える。監査に番号は増えない`, async () => {
      const number = newNumber();
      const userId = await makeUser(number);
      await m.runAsSystem(() => run(userId));
      assert.deepEqual(await phoneOf(userId), { status: "withdrawn", number: null, verified: false });
      const audits = await m.db.select().from(m.AuditLogTable).where(m.eq(m.AuditLogTable.targetId, userId));
      assert.ok(audits.length > 0 && !JSON.stringify(audits).includes(number));

      const other = await makeUser(null);
      await confirm(other, number);
      assert.deepEqual(await phoneOf(other), { status: "active", number, verified: true });
    });
  }

  test("戻ってきた本人は番号が空で、確かめ直して同じ番号を使える", async () => {
    const number = newNumber();
    const userId = await makeUser(number);
    await m.runAsSystem(() => m.withdraw(userId));
    await m.runAsSystem(() =>
      m.withAfterCommit(undefined, (tx) =>
        m.userService.createSignupUser({
          email: emailOf(userId), name: nameOf(userId), role: "user", existingUserId: userId, signup: { entry: "signup", method: "email" }, tx,
        }),
      ),
    );
    assert.deepEqual(await phoneOf(userId), { status: "active", number: null, verified: false });
    await confirm(userId, number);
    assert.deepEqual(await phoneOf(userId), { status: "active", number, verified: true });
  });

  test("休会・ロック・凍結の人は番号を保つ。凍結された人は自分で退会できず、管理者が消しても番号は残り、ほかの人は 409", async () => {
    for (const status of ["inactive", "security_locked", "banned"] as const) {
      const number = newNumber();
      const userId = await makeUser(number);
      await change(userId, status);
      assert.deepEqual(await phoneOf(userId), { status, number, verified: true });
      if (status !== "banned") continue;

      await assert.rejects(m.runAsSystem(() => m.withdraw(userId)), (error: { status?: number }) => error.status === 400);
      // 退会の要求が状態を読んだ後に凍結が入った時
      await assert.rejects(
        m.runAsSystem(() => m.withAfterCommit(undefined, (tx) => m.userService.withdrawUser({ userId, fromStatus: "active", trigger: "self_withdraw", tx }))),
        isConflict,
      );
      assert.deepEqual(await phoneOf(userId), { status, number, verified: true });

      await m.runAsSystem(() => m.userService.softDelete({ userId }));
      assert.deepEqual(await phoneOf(userId), { status: "withdrawn", number, verified: true });
      const other = await makeUser(null);
      await assert.rejects(confirm(other, number), isConflict);
    }
  });

  test("+810… で保存した行と +81… は同じ番号: どちらで来てもほかの人は 409、本人は通り、書く値は +81…", async () => {
    const digits = newDigits();
    const [one, withZero] = [`+81${digits}`, `+810${digits}`];
    const owner = await makeUser(withZero);
    for (const phoneNumber of [one, withZero]) {
      await assert.rejects(m.assertPhoneAvailability({ phoneNumber }), isConflict);
      await m.assertPhoneAvailability({ phoneNumber, excludeUserId: owner });
    }
    await confirm(owner, withZero);
    assert.equal((await phoneOf(owner)).number, one);
    await assert.rejects(m.assertPhoneAvailability({ phoneNumber: withZero }), isConflict);
  });

  test("過去の行を空ける道具: 試し走りは書かず、凍結と履歴の無い行を残し、打ち直すと 0", async () => {
    const number = { withdrawn: newNumber(), deleted: newNumber(), banned: newNumber(), bannedDeleted: newNumber(), unknown: newNumber(), living: newNumber() };
    const withdrawn = await makeUser(number.withdrawn, { status: "withdrawn" });
    const deleted = await makeUser(number.deleted, { deletedAt: new Date() });
    const banned = await makeUser(number.banned, { status: "withdrawn", deletedAt: new Date() });
    const bannedDeleted = await makeUser(number.bannedDeleted, { status: "banned", deletedAt: new Date() });
    const unknown = await makeUser(number.unknown, { status: "withdrawn" });
    const living = await makeUser(number.living);
    const at = (day: number) => new Date(Date.UTC(2026, 0, day));
    await m.db.insert(m.UserStatusHistoryTable).values([
      // 前に凍結から退会済みになり、戻った後に自分で退会した人: 最後の退会で決まる
      { userId: withdrawn, fromStatus: "banned", toStatus: "withdrawn", trigger: "admin_change_status", changedAt: at(1) },
      { userId: withdrawn, fromStatus: "active", toStatus: "withdrawn", trigger: "self_withdraw", changedAt: at(2) },
      { userId: banned, fromStatus: "banned", toStatus: "withdrawn", trigger: "admin_soft_delete", changedAt: at(1) },
    ]);
    const own = { userIds: [withdrawn, deleted, banned, bannedDeleted, unknown, living] };

    assert.deepEqual(await m.freeEndedPhoneNumbers({ ...own, dryRun: true }), { dryRun: true, freed: 2, keptBanned: 2, keptUnknown: 1 });
    assert.equal((await phoneOf(withdrawn)).number, number.withdrawn);

    assert.deepEqual(await m.freeEndedPhoneNumbers({ ...own, dryRun: false }), { dryRun: false, freed: 2, keptBanned: 2, keptUnknown: 1 });
    for (const id of [withdrawn, deleted]) assert.deepEqual([(await phoneOf(id)).number, (await phoneOf(id)).verified], [null, false]);
    for (const [id, kept] of [[banned, number.banned], [bannedDeleted, number.bannedDeleted], [unknown, number.unknown], [living, number.living]]) {
      assert.deepEqual([(await phoneOf(id)).number, (await phoneOf(id)).verified], [kept, true]);
    }

    assert.equal((await m.freeEndedPhoneNumbers({ ...own, dryRun: false })).freed, 0);
    assert.equal((await m.freeEndedPhoneNumbers({ ...own, dryRun: false, includeUnknown: true })).freed, 1);
    assert.equal((await phoneOf(unknown)).number, null);
  });
});
