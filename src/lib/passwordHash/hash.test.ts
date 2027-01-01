// パスワードのハッシュ(lib passwordHash の入口 "./server"): 今の形・古い形の照合・上限・崩れた値・作り直しの判断
// 固定の値はこの lib の外(node の crypto を直に呼ぶ)で作った物
// 実行: pnpm test src/lib/passwordHash/hash.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { hashPassword, hashPasswordPreservingNullish, needsRehash, passwordHashMethodOf, verifyPassword } from "./server";

const PASSWORD = "pw-fixture-123";
const OLD =
  "00112233445566778899aabbccddeeff:e137f000ebad2f114d8060a4e3008c83dd99f29c703b7bed69bc1ab3ce7efca77535284432577a050588a2cea8d0eafe47d08e2c9fd125a4a09296977643776a";
const SALT = "BwcHBwcHBwcHBwcHBwcHBw";
const DIGEST = "NchvH4o20Ayofmaml/aq0PsWt/wOVlKMBF1y5OKy8yg";
const CURRENT = `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${DIGEST}`;

test("新しいハッシュは Argon2id の PHC の形で、毎回違う salt、照合に通る", async () => {
  const [first, second] = [await hashPassword(PASSWORD), await hashPassword(PASSWORD)];
  assert.match(first, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(PASSWORD, first), true);
  assert.equal(await verifyPassword(`${PASSWORD} `, first), false);
  assert.equal(passwordHashMethodOf(first), "argon2id");
  assert.equal(needsRehash(first), false);
});

test("任意の項目用: undefined はそのまま、null と空文字は null、ほかは今の形のハッシュ", async () => {
  assert.equal(await hashPasswordPreservingNullish(undefined), undefined);
  assert.equal(await hashPasswordPreservingNullish(null), null);
  assert.equal(await hashPasswordPreservingNullish(""), null);
  const hash = await hashPasswordPreservingNullish(PASSWORD);
  assert.equal(passwordHashMethodOf(hash), "argon2id");
  assert.equal(await verifyPassword(PASSWORD, hash), true);
});

test("固定の値: 古い形も今の形も照合に通り、違うパスワードは通らない", async () => {
  for (const [hash, method, rehash] of [[OLD, "scrypt", true], [CURRENT, "argon2id", false]] as const) {
    assert.equal(await verifyPassword(PASSWORD, hash), true, method);
    assert.equal(await verifyPassword("pw-fixture-124", hash), false, method);
    assert.equal(passwordHashMethodOf(hash), method);
    assert.equal(needsRehash(hash), rehash);
  }
});

test("値に書かれた強さで照合し、今より弱ければ作り直し、強ければそのまま", async () => {
  const at = (m: number, t: number, p: number) => `$argon2id$v=19$m=${m},t=${t},p=${p}$${SALT}$${DIGEST}`;
  // 強さが違えば同じ鍵にはならない = 値の強さを使っている
  assert.equal(await verifyPassword(PASSWORD, at(19_456, 1, 1)), false);
  assert.equal(needsRehash(at(19_455, 2, 1)), true);
  assert.equal(needsRehash(at(19_456, 1, 1)), true);
  assert.equal(needsRehash(at(65_536, 4, 4)), false);
  assert.equal(needsRehash(`$argon2id$v=19$m=19456,t=2,p=1$BwcHBwcHBwc$${DIGEST}`), true);
});

test("上限を超える値・崩れた値・知らない形は、投げずに false / null", async () => {
  const broken = [
    null,
    undefined,
    "",
    "hash",
    "aa:bb",
    OLD.slice(0, -2),
    `${OLD}:x`,
    `$argon2id$v=19$m=65537,t=2,p=1$${SALT}$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=5,p=1$${SALT}$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=2,p=5$${SALT}$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=0,p=1$${SALT}$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=2,p=0$${SALT}$${DIGEST}`,
    `$argon2id$v=19$m=31,t=2,p=4$${SALT}$${DIGEST}`,
    `$argon2id$v=16$m=19456,t=2,p=1$${SALT}$${DIGEST}`,
    `$argon2i$v=19$m=19456,t=2,p=1$${SALT}$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=2,p=1$BwcH$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=2,p=1$${"A".repeat(88)}$${DIGEST}`,
    `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$AAAA`,
    `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${"A".repeat(88)}`,
    `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${DIGEST}=`,
    `$argon2id$v=19$m=19456,t=2,p=1$${SALT}`,
  ];
  for (const hash of broken) {
    assert.equal(await verifyPassword(PASSWORD, hash), false, String(hash));
    assert.equal(passwordHashMethodOf(hash), null, String(hash));
    assert.equal(needsRehash(hash), false, String(hash));
  }
});
