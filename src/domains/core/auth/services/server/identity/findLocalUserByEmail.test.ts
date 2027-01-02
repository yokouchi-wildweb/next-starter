// src/domains/core/auth/services/server/identity/findLocalUserByEmail.test.ts
// メールで自前のアカウントを引く検査(DB なし。user の末端のファインダーと身元の表は偽物)
// 実行: pnpm test src/domains/core/auth/services/server/identity/findLocalUserByEmail.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

/** 自前の身元を持つ利用者の id */
let owners: string[] = [];
mock.module("@/domains/core/user/services/server/finders/listActiveByEmail", {
  namedExports: { listActiveByEmail: async () => [{ id: "u1" }, { id: "u2" }] },
});
mock.module("../connections/store", {
  namedExports: {
    findIdentityOfUser: async (userId: string, issuer: string) => (issuer === "local" && owners.includes(userId) ? { id: `idn-${userId}`, subject: userId } : null),
  },
});

let findLocalUserByEmail: typeof import("./findLocalUserByEmail").findLocalUserByEmail;
before(async () => {
  ({ findLocalUserByEmail } = await import("./findLocalUserByEmail"));
});

test("自前の身元を持つ最初の行と、その身元。誰も持たなければ null", async () => {
  owners = ["u2"];
  const found = await findLocalUserByEmail("a@example.com");
  assert.deepEqual([found?.user.id, found?.identity.id], ["u2", "idn-u2"]);
  owners = [];
  assert.equal(await findLocalUserByEmail("a@example.com"), null);
});
