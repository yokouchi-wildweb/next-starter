// src/lib/crud/drizzle/service/audit.test.ts
//
// crud の監査の記録の道具(createAuditHooks)の削除の行(DB なし、記録係は偽物):
// - audit.wrapperRecorded に宣言した動詞は、1 件の delete / hardDelete(single)では書かない(wrapper が理由つきで書く)
// - 宣言の無い動詞・bulk(single を渡さない)の削除は今どおり 1 行書く
// 実行: pnpm test src/lib/crud/drizzle/service/audit.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

import type { AuditConfig, CrudServiceOptions, DbExecutor } from "../types";

let createAuditHooks: typeof import("./audit").createAuditHooks;
before(async () => {
  ({ createAuditHooks } = await import("./audit"));
});

function hooksWith(wrapperRecorded?: AuditConfig["wrapperRecorded"]) {
  const actions: string[] = [];
  const audit: AuditConfig = {
    enabled: true,
    targetType: "user",
    actionPrefix: "user",
    wrapperRecorded,
    recorder: { record: async (entry: { action: string }) => void actions.push(entry.action) } as unknown as AuditConfig["recorder"],
  };
  const hooks = createAuditHooks({} as never, {} as never, { registration: "user", audit } as unknown as CrudServiceOptions<Record<string, unknown>>);
  return { hooks, actions };
}

const tx = {} as DbExecutor;
const before_ = { id: "u1", email: "a@example.com" };

test("宣言した動詞は 1 件の削除で書かない(hardDelete・delete)", async () => {
  const { hooks, actions } = hooksWith(["deleted", "hard_deleted"]);
  await hooks.auditOnDelete(tx, before_, { hard: true, single: true });
  await hooks.auditOnDelete(tx, before_, { hard: false, single: true });
  assert.deepEqual(actions, []);
});

test("bulk の削除(single なし)は宣言があっても今どおり書く", async () => {
  const { hooks, actions } = hooksWith(["hard_deleted"]);
  await hooks.auditOnDelete(tx, before_, { hard: true });
  assert.deepEqual(actions, ["user.hard_deleted"]);
});

test("宣言の無い動詞・宣言の無いサービスは 1 行書く", async () => {
  const declared = hooksWith(["hard_deleted"]);
  await declared.hooks.auditOnDelete(tx, before_, { hard: false, single: true });
  assert.deepEqual(declared.actions, ["user.deleted"]);
  const plain = hooksWith(undefined);
  await plain.hooks.auditOnDelete(tx, before_, { hard: true, single: true });
  assert.deepEqual(plain.actions, ["user.hard_deleted"]);
});
