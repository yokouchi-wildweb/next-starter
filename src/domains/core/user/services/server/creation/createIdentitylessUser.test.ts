// src/domains/core/user/services/server/creation/createIdentitylessUser.test.ts
//
// 身元を持たない利用者の公開の作り手 createIdentitylessUser の検査(DB なし)。
// 節目の TX・名前の規則・状態の履歴・節目・監査・役割の判定・base を差し替える。
// - 1 つの節目の TX で: 名前の規則の中で insert(active・email null・パスワードなし)→ 状態の履歴(via ごとのきっかけ)→ 節目 created(via)→ 監査 user.created
// - 呼び手の tx を渡せばその中で(節目の TX をもう開かない)
// - 断る: 空の providerUid・使えない役割・同じ id の行(unique 違反 → 409)
// 実行: pnpm test src/domains/core/user/services/server/creation/createIdentitylessUser.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const calls: string[] = [];
const state = {
  insertError: null as unknown,
  inserted: [] as Record<string, unknown>[],
  transitions: [] as Record<string, unknown>[],
  milestones: [] as Array<{ milestone: string; event: Record<string, unknown>; tx: unknown }>,
  audits: [] as Record<string, unknown>[],
  disabledRoles: new Set<string>(),
};

const makeTx = (label: string) => ({
  label,
  insert: () => ({
    values: (values: Record<string, unknown>) => ({
      returning: async () => {
        calls.push(`insert:${label}`);
        if (state.insertError) throw state.insertError;
        state.inserted.push(values);
        return [{ id: "new-user", ...values }];
      },
    }),
  }),
});

mock.module("@/domains/core/user/services/server/lifecycle", {
  namedExports: {
    withUserLifecycleTransaction: async (tx: unknown, handler: (tx: unknown) => Promise<unknown>) => {
      calls.push(tx ? "lifecycleTx:outer" : "lifecycleTx:own");
      return handler(tx ?? makeTx("own"));
    },
    lifecycleBaseOf: (user: { id: string; isDemo: boolean }) => ({ userId: user.id, isDemo: user.isDemo }),
    runUserLifecycle: async (milestone: string, event: Record<string, unknown>, tx: unknown) => {
      calls.push(`milestone:${milestone}`);
      state.milestones.push({ milestone, event, tx });
    },
  },
});
mock.module("@/domains/core/user/services/server/helpers/nameAvailability", {
  namedExports: {
    withUserNameGuard: async (params: { name: string; tx: { label: string } }, write: (tx?: unknown) => Promise<unknown>) => {
      calls.push(`nameGuard:${params.name}:${params.tx.label}`);
      return write(params.tx);
    },
  },
});
mock.module("@/domains/core/user/services/server/statusHistory", {
  namedExports: {
    recordStatusTransition: async (input: Record<string, unknown>) => {
      calls.push("transition");
      state.transitions.push(input);
    },
  },
});
mock.module("@/domains/core/auditLog/services/server", {
  namedExports: {
    auditLogger: {
      record: async (input: Record<string, unknown>) => {
        calls.push("audit");
        state.audits.push(input);
      },
    },
  },
});
mock.module("@/domains/core/user/utils/roleHelpers", {
  namedExports: {
    assertRoleEnabled: (role: string) => {
      if (state.disabledRoles.has(role)) throw new DomainError("このロールは使えません");
    },
  },
});
mock.module("../userBase", {
  namedExports: { userBase: { invalidateRequestMemo: () => calls.push("memo") } },
});

let createIdentitylessUser: typeof import("./createIdentitylessUser").createIdentitylessUser;
before(async () => {
  ({ createIdentitylessUser } = await import("./createIdentitylessUser"));
});

beforeEach(() => {
  calls.length = 0;
  state.insertError = null;
  state.inserted = [];
  state.transitions = [];
  state.milestones = [];
  state.audits = [];
  state.disabledRoles = new Set();
});

const input = { name: "シミュレーター 1", providerType: "local" as const, providerUid: "simulator:abc", via: "admin" as const };

test("1 つの節目の TX で 名前の規則 → insert → 状態の履歴 → 節目 created(via)→ 監査 user.created", async () => {
  const user = await createIdentitylessUser(input);
  assert.equal(user.id, "new-user");
  assert.deepEqual(calls, ["lifecycleTx:own", "nameGuard:シミュレーター 1:own", "insert:own", "memo", "transition", "milestone:created", "audit"]);
  const row = state.inserted[0];
  assert.equal(row.status, "active");
  assert.equal(row.email, null);
  assert.equal(row.localPassword, null);
  assert.equal(row.providerType, "local");
  assert.equal(row.providerUid, "simulator:abc");
  assert.equal(row.isDemo, false);
  assert.equal(row.role, "user");
  assert.equal(state.transitions[0].trigger, "admin_create");
  assert.equal(state.transitions[0].toStatus, "active");
  assert.equal(state.milestones[0].event.via, "admin");
  assert.equal(state.audits[0].action, "user.created");
  assert.equal((state.audits[0].after as Record<string, unknown>).via, "admin");
});

test("via ごとの状態の履歴のきっかけ: demo・seed = demo_create、admin = admin_create", async () => {
  for (const [via, trigger] of [["demo", "demo_create"], ["seed", "demo_create"], ["admin", "admin_create"]] as const) {
    state.transitions = [];
    await createIdentitylessUser({ ...input, providerType: "custom", via, isDemo: via !== "admin" });
    assert.equal(state.transitions[0].trigger, trigger, via);
  }
});

test("呼び手の tx を渡せばその中で書く(節目の TX を自分で開かない)", async () => {
  const outer = makeTx("outer");
  await createIdentitylessUser({ ...input, tx: outer as never });
  assert.deepEqual(calls.slice(0, 3), ["lifecycleTx:outer", "nameGuard:シミュレーター 1:outer", "insert:outer"]);
  assert.equal(state.milestones[0].tx, outer);
});

test("断る: 空の providerUid・使えない役割は書かない、同じ id の行は 409", async () => {
  await assert.rejects(createIdentitylessUser({ ...input, providerUid: "  " }), DomainError);
  state.disabledRoles.add("editor");
  await assert.rejects(createIdentitylessUser({ ...input, role: "editor" }), DomainError);
  assert.equal(calls.includes("insert:own"), false);
  state.insertError = Object.assign(new Error("duplicate key"), { code: "23505" });
  await assert.rejects(createIdentitylessUser(input), (error: unknown) => error instanceof DomainError && error.status === 409);
  assert.equal(calls.includes("audit"), false);
});
