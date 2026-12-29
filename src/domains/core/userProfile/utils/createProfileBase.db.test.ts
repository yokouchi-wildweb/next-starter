// src/domains/core/userProfile/utils/createProfileBase.db.test.ts
// createProfileBase の audit と updateByUserId の実 DB テスト（audit_logs に行が入ること、空の配列が null になること）。
// 開発 DB に専用の表 test_profile_audit_items を作り、終了時に DROP する。audit_logs には target_type `testProfileAudit` の行を作り、終了時に消す。
// 数えるのは自分の行(target_type `testProfileAudit`)だけ: db の群では他の試験が同時に audit_logs に書くので、表の全体の件数は比べない。
// 開発 DB は本番と同じ接続先なので、自分の行を残さないことを終わりに確かめる。
// DATABASE_URL が無ければ全件 skip。先に audit_logs が push 済みであること。
// 実行: pnpm test --db src/domains/core/userProfile/utils/createProfileBase.db.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";
import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

const TARGET_TYPE = "testProfileAudit";
const TestTable = pgTable("test_profile_audit_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().unique(),
  city: text("city"),
  memo: text("memo"),
  tags: text("tags").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

describe("createProfileBase の audit（実 DB）", { skip }, () => {
  let db: typeof import("@/lib/drizzle").db;
  let executeWrite: typeof import("@/lib/drizzle").executeWrite;
  let runAsSystem: typeof import("@/lib/audit/server").runAsSystem;
  let base: import("../types").ProfileBase;

  /** 自分の行(target_type `testProfileAudit`)の数 */
  const ownCount = async () => Number((await db.execute(sql`select count(*)::int as n from audit_logs where target_type = ${TARGET_TYPE}`))[0].n);
  const deleteOwn = () => executeWrite(db, sql`delete from audit_logs where target_type = ${TARGET_TYPE}`, { registration: "auditLog" });
  const rows = async (targetId: string) =>
    (await db.execute(sql`select action from audit_logs where target_type = ${TARGET_TYPE} and target_id = ${targetId}`)) as unknown as { action: string }[];

  before(async () => {
    ({ db, executeWrite } = await import("@/lib/drizzle"));
    ({ runAsSystem } = await import("@/lib/audit/server"));
    const { auditLogger } = await import("@/domains/core/auditLog/services/server");
    const { createProfileBase } = await import("./createProfileBase");
    // 前の実行が途中で止まって残した自分の行があれば先に消す(数え始めを 0 に)
    await deleteOwn();
    await db.execute(sql`drop table if exists test_profile_audit_items`);
    await db.execute(sql`create table test_profile_audit_items (
      id uuid primary key default gen_random_uuid(), user_id uuid not null unique, city text, memo text, tags text[],
      created_at timestamptz not null default now(), updated_at timestamptz not null default now())`);
    base = createProfileBase(TestTable, {
      registration: "testProfile",
      audit: { enabled: true, targetType: TARGET_TYPE, actionPrefix: "test_profile_audit", trackedFields: ["city"], recorder: auditLogger },
    });
  });

  after(async () => {
    await deleteOwn();
    await db.execute(sql`drop table if exists test_profile_audit_items`);
    const left = await ownCount();
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
    assert.equal(left, 0, "自分の audit_logs の行を残さない");
  });

  test("追跡項目の更新で 1 行入り、追跡外だけの更新では増えない", async () => {
    const userId = randomUUID();
    const created = (await runAsSystem(() => base.create({ userId, city: "a", memo: "m" }))) as { id: string };
    const start = (await rows(created.id)).length;
    const updated = await runAsSystem(() => base.updateByUserId(userId, { city: "b" }));
    assert.equal((updated as { city?: string }).city, "b");
    const afterTracked = await rows(created.id);
    assert.equal(afterTracked.length, start + 1);
    assert.ok(afterTracked.some((row) => row.action === "test_profile_audit.updated"));
    await runAsSystem(() => base.updateByUserId(userId, { memo: "n" }));
    assert.equal((await rows(created.id)).length, start + 1);
  });

  test("空の配列は null で保存され、不在の userId は null を返して書かない", async () => {
    const userId = randomUUID();
    await runAsSystem(() => base.create({ userId, tags: ["x"] }));
    const updated = await runAsSystem(() => base.updateByUserId(userId, { tags: [] }));
    assert.equal((updated as { tags?: unknown }).tags, null);
    assert.equal(await runAsSystem(() => base.updateByUserId(randomUUID(), { city: "z" })), null);
  });
});
