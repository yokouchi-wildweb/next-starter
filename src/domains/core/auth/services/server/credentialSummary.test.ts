// src/domains/core/auth/services/server/credentialSummary.test.ts
//
// 資格の要約(getCredentialSummary)の検査(DB・提供元なし。userService・身元の読み・許可の一覧は偽物)。
// - 事実からの要約: 自前のハッシュ / 外部の login / デモ、重ねた時の並び
// - 居ない → null、ハッシュは返さない、自前の身元の login の許可は oauth に数えない
// 実行: pnpm test src/domains/core/auth/services/server/credentialSummary.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

const state = {
  user: null as Record<string, unknown> | null,
  local: null as unknown,
  former: null as { issuer: string; subject: string } | null,
  grants: [] as Array<{ use: string; issuer: string; subject: string }>,
};
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { get: async () => state.user } },
});
mock.module("./identity/identityReads", { namedExports: { localCredentialOf: async () => state.local } });
mock.module("./identity/formerAccount", { namedExports: { formerAccountOf: async () => state.former } });
mock.module("./connections/store", { namedExports: { LOGIN_USE: "login", listGrantsOfUser: async () => state.grants } });

let m: typeof import("./credentialSummary");
before(async () => {
  m = await import("./credentialSummary");
});

const facts = { isDemo: false, ownPassword: false, otherLogin: false };

test("事実からの要約", () => {
  assert.deepEqual(m.summarizeCredentials({ ...facts, ownPassword: true }), { hasPassword: true, methods: ["pwd"], selfPasswordChange: true });
  assert.deepEqual(m.summarizeCredentials(facts), { hasPassword: false, methods: [], selfPasswordChange: false });
  assert.deepEqual(m.summarizeCredentials({ ...facts, isDemo: true }).methods, ["token"]);
  assert.deepEqual(m.summarizeCredentials({ ...facts, otherLogin: true }), { hasPassword: false, methods: ["oauth"], selfPasswordChange: false });
  assert.deepEqual(m.summarizeCredentials({ ...facts, ownPassword: true, otherLogin: true }).methods, ["pwd", "oauth"]);
});

test("getCredentialSummary: 居なければ null、ハッシュは返さない、自前の身元の login は oauth に数えない", async () => {
  state.user = null;
  assert.equal(await m.getCredentialSummary("u1"), null);
  state.user = { id: "u1", isDemo: false };
  state.local = { identity: { id: "i1" }, credential: { hash: "salt:hash" } };
  state.grants = [{ use: "login", issuer: "local", subject: "s" }];
  const summary = await m.getCredentialSummary("u1");
  assert.deepEqual(Object.keys(summary ?? {}).sort(), ["hasPassword", "loginIssuers", "methods", "selfPasswordChange"]);
  assert.deepEqual(summary?.methods, ["pwd"]);
  assert.deepEqual(summary?.loginIssuers, ["local"]);
  state.grants = [
    { use: "login", issuer: "local", subject: "s" },
    { use: "notify", issuer: "https://access.line.me#provider=1", subject: "U1" },
  ];
  assert.deepEqual((await m.getCredentialSummary("u1"))?.methods, ["pwd"]);
  state.grants.push({ use: "login", issuer: "https://accounts.google.com", subject: "g1" });
  assert.deepEqual((await m.getCredentialSummary("u1"))?.methods, ["pwd", "oauth"]);
  // login の許可のある身元の発行元だけ(notify は数えない)、字面の順
  assert.deepEqual((await m.getCredentialSummary("u1"))?.loginIssuers, ["https://accounts.google.com", "local"]);
});

test("以前の土台の人: 本人の要約では持たない人、管理者の要約では canSetPassword。外部ログインだけの人はどちらも無い", async () => {
  const google = { use: "login", issuer: "https://accounts.google.com", subject: "g1" };
  Object.assign(state, { user: { id: "u1", isDemo: false }, local: null, grants: [google], former: null });
  assert.equal((await m.getAdminCredentialSummary("u1"))?.canSetPassword, false);

  state.former = { issuer: "https://securetoken.google.com/p", subject: "f1" };
  const admin = await m.getAdminCredentialSummary("u1");
  assert.deepEqual([admin?.canSetPassword, admin?.hasPassword, admin?.lock], [true, false, null]);
  const own = await m.getCredentialSummary("u1");
  assert.deepEqual([own?.selfPasswordChange, own && "canSetPassword" in own], [false, false]);

  Object.assign(state, { former: null, local: { identity: { id: "i1" }, credential: { hash: "salt:hash" } } });
  assert.equal((await m.getAdminCredentialSummary("u1"))?.canSetPassword, true);
});
