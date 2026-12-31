// keyedHash の検査: 残した値と比べ続けるので、同じ入力の値は変わってはならない(固定の値)
// 実行: pnpm test src/lib/jwt/keyedHash.test.ts
import { before, test } from "node:test";
import assert from "node:assert/strict";

let keyedHash: typeof import("./keyedHash").keyedHash;
before(async () => {
  process.env.AUTH_JWT_SECRET = "test-secret";
  ({ keyedHash } = await import("./keyedHash"));
});

test("秘密・札・値から決まる固定の値", () => {
  assert.equal(keyedHash("phoneVerification.code", "c-1:123456"), "de38a06bcd1c04987077d9ecbb032c6e95b13303ec4ee3ca7b6b6f35194e801d");
});

test("札が違えば別の値", () => {
  assert.notEqual(keyedHash("auth.a", "x"), keyedHash("auth.b", "x"));
});
