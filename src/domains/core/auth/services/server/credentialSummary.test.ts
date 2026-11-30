// src/domains/core/auth/services/server/credentialSummary.test.ts
//
// 資格の要約(getCredentialSummary)の検査(DB なし。userService は偽物)。
// - provider_type ごとの読み替え: email / local(ハッシュあり・なし)/ custom / 外部の提供元
// - 居ない → null、ハッシュは返さない
// 実行: pnpm test src/domains/core/auth/services/server/credentialSummary.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

let row: Record<string, unknown> | null = null;
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { findByIdWithSecrets: async () => row } },
});

let m: typeof import("./credentialSummary");
before(async () => {
  m = await import("./credentialSummary");
});

test("provider_type ごとの読み替え", () => {
  assert.deepEqual(m.summarizeCredentials({ providerType: "email", localPassword: null }), {
    hasPassword: true,
    methods: ["pwd", "link"],
    selfPasswordChange: true,
  });
  assert.deepEqual(m.summarizeCredentials({ providerType: "local", localPassword: "salt:hash" }), {
    hasPassword: true,
    methods: ["pwd"],
    selfPasswordChange: false,
  });
  assert.deepEqual(m.summarizeCredentials({ providerType: "local", localPassword: null }), {
    hasPassword: false,
    methods: [],
    selfPasswordChange: false,
  });
  assert.deepEqual(m.summarizeCredentials({ providerType: "custom", localPassword: null }).methods, ["token"]);
  for (const providerType of ["google.com", "line", "oidc", "saml"]) {
    assert.deepEqual(m.summarizeCredentials({ providerType, localPassword: null }), {
      hasPassword: false,
      methods: ["oauth"],
      selfPasswordChange: false,
    });
  }
});

test("getCredentialSummary: 居なければ null、ハッシュは返さない", async () => {
  row = null;
  assert.equal(await m.getCredentialSummary("u1"), null);
  row = { id: "u1", providerType: "local", localPassword: "salt:hash" };
  const summary = await m.getCredentialSummary("u1");
  assert.deepEqual(Object.keys(summary ?? {}).sort(), ["hasPassword", "methods", "selfPasswordChange"]);
});
