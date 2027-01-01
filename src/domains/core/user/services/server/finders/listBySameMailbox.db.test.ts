// src/domains/core/user/services/server/finders/listBySameMailbox.db.test.ts
// 同じ受信箱の行の引き方の実 DB テスト。DATABASE_URL が無ければ skip。
// Gmail は点違い・googlemail.com・論理削除の行も、ぴったり同じ行 → 本登録済み → 作った順。Gmail でなければぴったり同じ行だけ
// 利用者を書いて試し、最後に消す
// 実行: pnpm test --db src/domains/core/user/services/server/finders/listBySameMailbox.db.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;
const userIds: string[] = [];

async function load() {
  const { db } = await import("@/lib/drizzle");
  const { inArray } = await import("drizzle-orm");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const { listBySameMailbox } = await import("./listBySameMailbox");
  return { db, inArray, UserTable, listBySameMailbox };
}
let m: Awaited<ReturnType<typeof load>>;

async function makeUser(email: string, values: { status?: "active" | "withdrawn"; deletedAt?: Date; minutes: number }): Promise<string> {
  const id = randomUUID();
  userIds.push(id);
  await m.db.insert(m.UserTable).values({
    id, role: "user", status: values.status ?? "active", name: `sm-${id.slice(0, 8)}`, email,
    deletedAt: values.deletedAt ?? null, createdAt: new Date(Date.UTC(2026, 0, 1, 0, values.minutes)),
  });
  return id;
}

describe("同じ受信箱の行(実 DB)", { skip }, () => {
  before(async () => {
    m = await load();
  });
  after(async () => {
    if (userIds.length > 0) await m.db.delete(m.UserTable).where(m.inArray(m.UserTable.id, userIds));
    await (m.db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("Gmail: 点違い・googlemail.com・論理削除の行も。ぴったり同じ行 → 本登録済み → 作った順", async () => {
    const box = `mailbox${randomUUID().replaceAll("-", "")}`;
    const dotted = (at: number) => `${box.slice(0, at)}.${box.slice(at)}`;
    const withdrawn = await makeUser(`${dotted(1)}@gmail.com`, { status: "withdrawn", minutes: 1 });
    const deleted = await makeUser(`${dotted(2)}@gmail.com`, { deletedAt: new Date(), minutes: 2 });
    const active = await makeUser(`${dotted(3)}@googlemail.com`, { minutes: 3 });
    const exact = await makeUser(`${box}@gmail.com`, { status: "withdrawn", minutes: 4 });
    await makeUser(`${box}x@gmail.com`, { minutes: 5 });
    await makeUser(`${box}@example.com`, { minutes: 6 });
    const idsOf = async (email: string) => (await m.listBySameMailbox(email)).map((row) => row.id);
    assert.deepEqual(await idsOf(`${box}@gmail.com`), [exact, active, withdrawn, deleted]);
    assert.deepEqual(await idsOf(`${dotted(4)}@gmail.com`), [active, withdrawn, deleted, exact]);
  });

  test("Gmail でなければ、ぴったり同じ行だけ(点違いは別の人)", async () => {
    const box = `mailbox${randomUUID().replaceAll("-", "")}`;
    const id = await makeUser(`${box}@example.com`, { minutes: 1 });
    await makeUser(`${box.slice(0, 1)}.${box.slice(1)}@example.com`, { minutes: 2 });
    assert.deepEqual((await m.listBySameMailbox(`${box}@example.com`)).map((row) => row.id), [id]);
    assert.deepEqual(await m.listBySameMailbox(""), []);
  });
});
