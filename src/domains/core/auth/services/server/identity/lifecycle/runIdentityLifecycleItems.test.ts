// src/domains/core/auth/services/server/identity/lifecycle/runIdentityLifecycleItems.test.ts
//
// 身元の節目の走らせ手の検査(DB なし。偽の tx、積み先は配列)。
// - 順: tx の段の required(一覧の順)→ 任意(savepoint)→ afterCommit を積む(走らせない)
// - required が投げる = 呼び手へ投げる / 任意が投げる = その savepoint だけ戻り、記録して続ける
// - enabled false・その節目を持たない項目は走らない
// 実行: pnpm test src/domains/core/auth/services/server/identity/lifecycle/runIdentityLifecycleItems.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { IdentityLifecycleItem } from "@/domains/core/auth/types";
import type { DbTransaction } from "@/lib/crud/server";

const log: string[] = [];

function fakeTx(name: string): DbTransaction {
  return {
    name,
    async transaction(cb: (tx: unknown) => Promise<unknown>) {
      try {
        return await cb(fakeTx(`${name}>sp`));
      } catch (error) {
        log.push(`rollback:${name}>sp`);
        throw error;
      }
    },
  } as unknown as DbTransaction;
}

const txName = (tx: DbTransaction) => (tx as unknown as { name: string }).name;

let runIdentityLifecycleItems: typeof import("./runIdentityLifecycleItems").runIdentityLifecycleItems;
before(async () => {
  ({ runIdentityLifecycleItems } = await import("./runIdentityLifecycleItems"));
});

beforeEach(() => {
  log.length = 0;
  mock.method(console, "error", (...args: unknown[]) => log.push(`error:${String(args[0])}`));
});

const event = { userId: "u1", isDemo: false, issuer: "https://access.line.me", subject: "U1" };

const entry = (name: string, plug: IdentityLifecycleItem) => ({ domain: "d", name, plug });

const recorder = (name: string, options: { required?: boolean; fail?: boolean } = {}): IdentityLifecycleItem => ({
  required: options.required,
  linked: {
    tx: async (e, tx) => {
      log.push(`tx:${name}:${e.subject}:${txName(tx)}`);
      if (options.fail) throw new Error(`${name} failed`);
    },
    afterCommit: async () => {
      log.push(`after:${name}`);
    },
  },
});

test("順: required(一覧の順)→ 任意(savepoint)→ afterCommit は積むだけ", async () => {
  const queued: string[] = [];
  await runIdentityLifecycleItems(
    [entry("opt", recorder("opt", { required: false })), entry("a", recorder("a")), entry("b", recorder("b"))],
    "linked",
    event,
    fakeTx("root"),
    (task) => queued.push(task.label),
  );
  assert.deepEqual(log, ["tx:a:U1:root", "tx:b:U1:root", "tx:opt:U1:root>sp"]);
  assert.deepEqual(queued, ["identityLifecycle d/opt.linked", "identityLifecycle d/a.linked", "identityLifecycle d/b.linked"]);
});

test("required が投げれば呼び手へ投げる(後の項目は走らない)", async () => {
  await assert.rejects(
    runIdentityLifecycleItems([entry("a", recorder("a", { fail: true })), entry("b", recorder("b"))], "linked", event, fakeTx("root"), () => {}),
    /a failed/,
  );
  assert.deepEqual(log, ["tx:a:U1:root"]);
});

test("任意が投げればその savepoint だけ戻して記録し、続ける", async () => {
  const queued: string[] = [];
  await runIdentityLifecycleItems(
    [entry("x", recorder("x", { required: false, fail: true })), entry("y", recorder("y", { required: false }))],
    "linked",
    event,
    fakeTx("root"),
    (task) => queued.push(task.label),
  );
  assert.equal(log[0], "tx:x:U1:root>sp");
  assert.equal(log[1], "rollback:root>sp");
  assert.ok(log[2].startsWith("error:[identityLifecycle] optional item failed: identityLifecycle d/x.linked"));
  assert.equal(log[3], "tx:y:U1:root>sp");
  assert.equal(queued.length, 2);
});

test("enabled false・その節目を持たない項目は走らない", async () => {
  const queued: string[] = [];
  await runIdentityLifecycleItems(
    [
      entry("off", { ...recorder("off"), enabled: () => false }),
      entry("unlinkedOnly", { unlinked: { tx: async () => void log.push("unlinked") } }),
    ],
    "linked",
    event,
    fakeTx("root"),
    (task) => queued.push(task.label),
  );
  assert.deepEqual(log, []);
  assert.deepEqual(queued, []);
});
