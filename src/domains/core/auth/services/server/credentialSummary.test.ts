// src/domains/core/auth/services/server/credentialSummary.test.ts
//
// 資格の要約(getCredentialSummary)の検査(DB・提供元なし。userService・身元の読み・メールのアカウント・許可の一覧は偽物)。
// - 事実からの要約: 自前のハッシュ / メールとパスワードのアカウント / 外部の login / デモ、重ねた時の並び
// - 居ない → null、ハッシュは返さない、メールのアカウントの login の許可は oauth に数えない
// 実行: pnpm test src/domains/core/auth/services/server/credentialSummary.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

const state = {
  user: null as Record<string, unknown> | null,
  local: null as unknown,
  passwordAccount: null as { issuer: string; subject: string } | null,
  former: null as { issuer: string; subject: string } | null,
  grants: [] as Array<{ use: string; issuer: string; subject: string }>,
};
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { get: async () => state.user } },
});
mock.module("./identity/identityReads", { namedExports: { localCredentialOf: async () => state.local } });
mock.module("./identity/passwordAccount", { namedExports: { passwordAccountOf: async () => state.passwordAccount } });
mock.module("./identity/formerAccount", { namedExports: { formerAccountOf: async () => state.former } });
mock.module("./connections/store", { namedExports: { LOGIN_USE: "login", listGrantsOfUser: async () => state.grants } });

let m: typeof import("./credentialSummary");
before(async () => {
  m = await import("./credentialSummary");
});

const facts = { isDemo: false, ownPassword: false, passwordAccount: false, otherLogin: false };

test("事実からの要約", () => {
  assert.deepEqual(m.summarizeCredentials({ ...facts, passwordAccount: true }), { hasPassword: true, methods: ["pwd", "link"], selfPasswordChange: true, passwordHolder: "provider" });
  assert.deepEqual(m.summarizeCredentials({ ...facts, ownPassword: true }), { hasPassword: true, methods: ["pwd"], selfPasswordChange: true, passwordHolder: "own" });
  assert.deepEqual(m.summarizeCredentials(facts), { hasPassword: false, methods: [], selfPasswordChange: false, passwordHolder: null });
  assert.deepEqual(m.summarizeCredentials({ ...facts, isDemo: true }).methods, ["token"]);
  assert.deepEqual(m.summarizeCredentials({ ...facts, otherLogin: true }), { hasPassword: false, methods: ["oauth"], selfPasswordChange: false, passwordHolder: null });
  assert.deepEqual(m.summarizeCredentials({ ...facts, ownPassword: true, otherLogin: true }).methods, ["pwd", "oauth"]);
});

test("getCredentialSummary: 居なければ null、ハッシュは返さない、メールのアカウントの login は oauth に数えない", async () => {
  state.user = null;
  assert.equal(await m.getCredentialSummary("u1"), null);
  state.user = { id: "u1", isDemo: false };
  state.local = { identity: { id: "i1" }, credential: { hash: "salt:hash" } };
  state.passwordAccount = null;
  state.grants = [{ use: "login", issuer: "local", subject: "s" }];
  const summary = await m.getCredentialSummary("u1");
  assert.deepEqual(Object.keys(summary ?? {}).sort(), ["hasPassword", "loginIssuers", "methods", "passwordHolder", "selfPasswordChange"]);
  assert.deepEqual(summary?.methods, ["pwd"]);
  assert.deepEqual(summary?.loginIssuers, ["local"]);
  state.local = null;
  state.passwordAccount = { issuer: "https://securetoken.google.com/p", subject: "f1" };
  state.grants = [
    { use: "login", issuer: "https://securetoken.google.com/p", subject: "f1" },
    { use: "notify", issuer: "https://access.line.me#provider=1", subject: "U1" },
  ];
  assert.deepEqual((await m.getCredentialSummary("u1"))?.methods, ["pwd", "link"]);
  state.grants.push({ use: "login", issuer: "https://accounts.google.com", subject: "g1" });
  assert.deepEqual((await m.getCredentialSummary("u1"))?.methods, ["pwd", "link", "oauth"]);
  // login の許可のある身元の発行元だけ(notify は数えない)、字面の順
  assert.deepEqual((await m.getCredentialSummary("u1"))?.loginIssuers, ["https://accounts.google.com", "https://securetoken.google.com/p"]);
});

test("以前の土台の人: 本人の要約では持たない人、管理者の要約では canSetPassword。外部ログインだけの人はどちらも無い", async () => {
  const google = { use: "login", issuer: "https://accounts.google.com", subject: "g1" };
  Object.assign(state, { user: { id: "u1", isDemo: false }, local: null, passwordAccount: null, grants: [google], former: null });
  assert.equal((await m.getAdminCredentialSummary("u1"))?.canSetPassword, false);

  state.former = { issuer: "https://securetoken.google.com/p", subject: "f1" };
  const admin = await m.getAdminCredentialSummary("u1");
  assert.deepEqual([admin?.canSetPassword, admin?.hasPassword, admin?.lock], [true, false, null]);
  const own = await m.getCredentialSummary("u1");
  assert.deepEqual([own?.selfPasswordChange, own?.passwordHolder, own && "canSetPassword" in own], [false, null, false]);

  Object.assign(state, { former: null, passwordAccount: { issuer: "https://securetoken.google.com/p", subject: "f1" } });
  assert.equal((await m.getAdminCredentialSummary("u1"))?.canSetPassword, true);
});
