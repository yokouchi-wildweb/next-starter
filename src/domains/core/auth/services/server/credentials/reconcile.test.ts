// src/domains/core/auth/services/server/credentials/reconcile.test.ts
//
// 資格の操作の照合(reconcileStaleIntents)の検査(DB・提供元なし。意図の表と口 auth は偽物)。
// - create_account: 行が在れば done、無ければ提供元のアカウントを消して compensated、id が無ければメールで引いて消す
// - set_login_email: 提供元を DB の値にして done、行が無ければ failed
// - set_login_phone: 提供元も利用者の行も見ずに done
// - set_password: 見比べる値が無いので failed / 1 件の失敗は記録して次へ(pending のまま)
// 実行: pnpm test src/domains/core/auth/services/server/credentials/reconcile.test.ts
import assert from "node:assert/strict";
import { mock, test } from "node:test";

import type { AuthIntentRow } from "../../../entities/authIntent/model";
import type { IntentStore } from "./intentStore";
import { reconcileStaleIntents, STALE_INTENT_MINUTES } from "./reconcile";

const NOW = new Date("2026-12-03T00:00:00Z");

function row(overrides: Partial<AuthIntentRow>): AuthIntentRow {
  return {
    id: "i",
    user_id: null,
    operation: "create_account",
    provider_type: "email",
    account_id: null,
    target: null,
    status: "pending",
    last_error: null,
    created_at: new Date(NOW.getTime() - 60 * 60_000),
    updated_at: NOW,
    closed_at: null,
    ...overrides,
  };
}

function setup(rows: AuthIntentRow[], opts: { userRows?: string[]; values?: Record<string, { email: string | null }> } = {}) {
  const calls: string[] = [];
  let before: Date | null = null;
  const store = {
    listStale: async (cutoff: Date, _limit: number, after?: { id: string }) => {
      before = cutoff;
      return after ? [] : rows;
    },
    close: async (id: string, status: string) => void calls.push(`close:${id}:${status}`),
  } as unknown as IntentStore;
  const operations = {
    findAccountByEmail: async (email: string) => (email === "orphan@example.com" ? { accountId: "acc-orphan" } : null),
    deleteAccount: async (id: string) => void calls.push(`delete:${id}`),
    updateAccount: async (id: string, input: Record<string, unknown>) => {
      if (id === "boom") throw new Error("provider down");
      calls.push(`update:${id}:${JSON.stringify(input)}`);
    },
  };
  const deps = {
    store,
    operations: () => operations as never,
    hasIdentity: async (accountId: string) => (opts.userRows ?? []).includes(accountId),
    loginValues: async (userId: string) => opts.values?.[userId] ?? null,
    now: () => NOW,
  };
  return { calls, deps, cutoff: () => before };
}

test("create_account: 行が在れば done、無ければ消して compensated、id が無ければメールで引いて消す", async () => {
  const { calls, deps, cutoff } = setup(
    [
      row({ id: "a", account_id: "acc-kept" }),
      row({ id: "b", account_id: "acc-lost" }),
      row({ id: "c", account_id: null, target: "orphan@example.com" }),
      row({ id: "d", account_id: null, target: "never@example.com" }),
    ],
    { userRows: ["acc-kept"] },
  );
  const result = await reconcileStaleIntents(deps);
  assert.deepEqual(calls, ["close:a:done", "delete:acc-lost", "close:b:compensated", "delete:acc-orphan", "close:c:compensated", "close:d:compensated"]);
  assert.equal(result.closed, 4);
  assert.equal(cutoff()?.getTime(), NOW.getTime() - STALE_INTENT_MINUTES * 60_000);
});

test("ログインの名前: 提供元を DB の値にして done、行が無ければ failed。パスワードは failed", async () => {
  const { calls, deps } = setup(
    [
      row({ id: "e", operation: "set_login_email", user_id: "u1", account_id: "acc-1", target: "new@example.com" }),
      row({ id: "g", operation: "set_login_email", user_id: "gone", account_id: "acc-2" }),
      row({ id: "w", operation: "set_password", user_id: "u1", account_id: "acc-1" }),
    ],
    { values: { u1: { email: "db@example.com" } } },
  );
  await reconcileStaleIntents(deps);
  assert.deepEqual(calls, [
    'update:acc-1:{"email":"db@example.com"}',
    "close:e:done",
    "close:g:failed",
    "close:w:failed",
  ]);
});

test("残った set_login_phone: 提供元の口も利用者の行も見ずに done で閉じる", async () => {
  const { calls, deps } = setup([
    row({ id: "p", operation: "set_login_phone", user_id: "u1", account_id: "acc-1", target: "+810000" }),
    row({ id: "q", operation: "set_login_phone", user_id: "gone", account_id: null, target: null }),
  ]);
  const result = await reconcileStaleIntents({
    ...deps,
    operations: () => assert.fail("提供元の口を引いた"),
    loginValues: async () => assert.fail("利用者の行を読んだ"),
  });
  assert.deepEqual(calls, ["close:p:done", "close:q:done"]);
  assert.equal(result.closed, 2);
  assert.equal(result.errors, 0);
});

test("1 件の失敗は記録して次へ(その意図は pending のまま)", async () => {
  const { calls, deps } = setup(
    [row({ id: "x", operation: "set_login_email", user_id: "u1", account_id: "boom" }), row({ id: "y", account_id: "acc-kept" })],
    { userRows: ["acc-kept"], values: { u1: { email: "db@example.com" } } },
  );
  mock.method(console, "error", () => {});
  const result = await reconcileStaleIntents(deps);
  assert.deepEqual(calls, ["close:y:done"]);
  assert.equal(result.errors, 1);
  assert.equal(result.closed, 1);
});
