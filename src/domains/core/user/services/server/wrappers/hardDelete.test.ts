// src/domains/core/user/services/server/wrappers/hardDelete.test.ts
//
// 物理削除の監査は 1 操作 1 行(DB なし): wrapper hardDelete が理由つきの user.hard_deleted を 1 行書き、users の監査の設定
// USER_AUDIT が wrapperRecorded で土台(crud)に同じ動詞を書かせない。土台・節目・ファイルの取り消し・監査の記録係は偽物
// 実行: pnpm test src/domains/core/user/services/server/wrappers/hardDelete.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

const records: Array<{ action: string; reason?: string | null }> = [];
const user = { id: "u1", isDemo: false, email: "a@example.com", name: "a", status: "withdrawn" };

mock.module("@/domains/core/auditLog/services/server", {
  namedExports: { auditLogger: { record: async (entry: { action: string; reason?: string | null }) => void records.push({ action: entry.action, reason: entry.reason }) } },
});
mock.module("@/domains/core/user/services/server/lifecycle", {
  namedExports: {
    lifecycleBaseOf: (u: { id: string; isDemo: boolean }) => ({ userId: u.id, isDemo: u.isDemo }),
    runUserLifecycle: async () => {},
  },
});
const realDrizzle = await import("@/lib/drizzle");
mock.module("@/lib/drizzle", {
  namedExports: { ...realDrizzle, withAfterCommit: async (_tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn({ tx: true }) },
});
mock.module("@/domains/core/storageObject/services/server/storageObjectService", {
  namedExports: { storageObjectService: { discardAllOwnedBy: async () => {} } },
});
mock.module("../userBase", {
  namedExports: {
    userBase: {
      getWithDeleted: async () => user,
      hardDelete: async () => {},
    },
  },
});

let hardDelete: typeof import("./hardDelete").hardDelete;
before(async () => {
  ({ hardDelete } = await import("./hardDelete"));
});

test("物理削除 1 回 = wrapper の user.hard_deleted 1 行(理由つき)、土台は同じ動詞を書かない宣言", async () => {
  await hardDelete({ userId: "u1", reason: "重複の行" });
  assert.deepEqual(records, [{ action: "user.hard_deleted", reason: "重複の行" }]);
  // crud が宣言した動詞を 1 件の削除で書かないこと自体は src/lib/crud/drizzle/service/audit.test.ts
  const { USER_AUDIT } = await import("../userAudit");
  assert.deepEqual([...(USER_AUDIT.wrapperRecorded ?? [])].sort(), ["deleted", "hard_deleted"]);
});
