// src/lib/passwordHash/firebaseScrypt.test.ts
// Firebase から持ち込んだハッシュ(lib passwordHash の入口 "./server"): 照合・保存の形と範囲・作り手・鍵の誤り
// 値はどれも公開の見本: https://github.com/firebase/scrypt の README.md と tests/03-more-values-different-key(.sh・-passwords.good)
// 実行: pnpm test src/lib/passwordHash/firebaseScrypt.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  FirebaseScryptKeysError,
  firebaseScryptKeysProblem,
  makeFirebaseScryptHash,
  needsRehash,
  passwordHashMethodOf,
  verifyPassword,
  type FirebaseScryptKeys,
  type FirebaseScryptKeysProblem,
} from "./server";

const KEYS = {
  signerKey: "jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==",
  saltSeparator: "Bw==",
  rounds: "8",
  memCost: "14",
};
const SAMPLE = {
  password: "user1password",
  salt: "42xEC+ixf3L2lw==",
  hash: "lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==",
};
const OTHER_KEYS = {
  ...KEYS,
  signerKey: "U01Ba7WbeBZyY/HjvbEp+N9KkB2h/oF7uSSbBSCj803usz1GV7YIhM+LlusLiU+t3qbz8hh5PLOUSekExEY04w==",
};
const OTHER_SAMPLES = [
  ["two space password", "gB192J7wht579b0T7A8Hb7XCG3ADuDyrHKMu+QexJzeTTc+qCz+pTp0sgL4gbWWG8wZobLttkGPGkC3Tal7L4g==", "GGc/eCzFj6DM0g=="],
  ["1 2 3 4 5 6 7 8 9", "gefWdbh3KAspOHWfRKCPORt4rnvTXMGnTTM2oDzOyJ04rG+o/tXbW5CinPNIRGb0ZJm6dEHzV4GzxJ7Yyqf+2A==", "LnAO2WiC8XtYvA=="],
] as const;

const toUrlForm = (value: string) => value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const stored = makeFirebaseScryptHash(SAMPLE, KEYS);

/** 誤りの種類・名前を言った env・値を持たないことを見る */
const keysError = (problem: FirebaseScryptKeysProblem, named: string[]) => (error: unknown) => {
  assert.ok(error instanceof FirebaseScryptKeysError);
  assert.equal(error.problem, problem);
  assert.deepEqual(error.message.match(/FIREBASE_PASSWORD_HASH_[A-Z_]+/g), named.map((name) => `FIREBASE_PASSWORD_HASH_${name}`));
  for (const value of [KEYS.signerKey, OTHER_KEYS.signerKey, SAMPLE.salt, SAMPLE.hash, SAMPLE.password, stored]) {
    assert.ok(!`${error.message}${JSON.stringify(error)}`.includes(value.replace(/=+$/, "")));
  }
  return true;
};
const ALL = ["SIGNER_KEY", "SALT_SEPARATOR", "ROUNDS", "MEM_COST"];

test("公開の見本: 正しいパスワードは true、違えば false(2 つのプロジェクトの鍵)", async () => {
  assert.equal(await verifyPassword(SAMPLE.password, stored, KEYS), true);
  assert.equal(await verifyPassword("user2password", stored, KEYS), false);
  for (const [password, hash, salt] of OTHER_SAMPLES) {
    const value = makeFirebaseScryptHash({ salt, hash }, OTHER_KEYS);
    assert.equal(await verifyPassword(password, value, OTHER_KEYS), true, password);
    assert.equal(await verifyPassword(`${password} `, value, OTHER_KEYS), false, password);
  }
});

test("保存の値は方式・強さ・鍵の指紋・塩・digest を持ち、鍵は持たない。いつも作り直す", () => {
  const [, method, parameters, salt, digest] = stored.split("$");
  assert.equal(method, "firebase-scrypt");
  assert.match(parameters, /^m=14,r=8,k=[A-Za-z0-9+/]{11}$/);
  assert.deepEqual([salt, digest], [SAMPLE.salt, SAMPLE.hash].map((value) => value.replace(/=+$/, "")));
  assert.ok(!stored.includes(KEYS.signerKey.slice(0, 11)));
  assert.equal(passwordHashMethodOf(stored), "firebase-scrypt");
  assert.equal(needsRehash(stored), true);
});

test("base64 と base64url のどちらで渡しても同じ値になり、どちらの鍵でも照らせる", async () => {
  const urlKeys = { signerKey: toUrlForm(KEYS.signerKey), saltSeparator: toUrlForm(KEYS.saltSeparator), rounds: 8, memCost: 14 };
  assert.equal(makeFirebaseScryptHash({ salt: toUrlForm(SAMPLE.salt), hash: toUrlForm(SAMPLE.hash) }, urlKeys), stored);
  assert.equal(await verifyPassword(SAMPLE.password, stored, urlKeys), true);
});

test("範囲の外・崩れた保存の値は知らない形: 鍵が無くても投げず、false / null", async () => {
  const broken = [
    stored.replace("m=14", "m=15"),
    stored.replace("m=14", "m=0"),
    stored.replace("r=8", "r=9"),
    stored.replace("r=8", "r=0"),
    stored.replace(/k=.{11}/, "k=short"),
    stored.replace(/\$[^$]+$/, "$AAAA"),
    stored.replace(/\$[^$]+$/, `$${"A".repeat(172)}`),
    stored.replace(/\$[^$]+\$([^$]+)$/, `$${"A".repeat(88)}$$$1`),
    `${stored}=`,
    stored.replace("firebase-scrypt", "firebase-scrypt2"),
  ];
  for (const hash of broken) {
    assert.notEqual(hash, stored);
    assert.equal(await verifyPassword(SAMPLE.password, hash), false, hash);
    assert.equal(passwordHashMethodOf(hash), null, hash);
    assert.equal(needsRehash(hash), false, hash);
  }
});

test("鍵が無い・一部が空・読めない・別のプロジェクトの物なら、false ではなく投げる(文は env の名前だけ)", async () => {
  const verify = (keys?: FirebaseScryptKeys) => verifyPassword(SAMPLE.password, stored, keys);
  await assert.rejects(verify(), keysError("missing", ALL));
  await assert.rejects(verify({ ...KEYS, saltSeparator: " ", rounds: undefined }), keysError("missing", ["SALT_SEPARATOR", "ROUNDS"]));
  await assert.rejects(verify({ ...KEYS, signerKey: "not base64!" }), keysError("broken", ["SIGNER_KEY"]));
  await assert.rejects(verify({ ...KEYS, rounds: "9", memCost: "x" }), keysError("broken", ["ROUNDS", "MEM_COST"]));
  await assert.rejects(verify(OTHER_KEYS), keysError("mismatch", ALL));
  await assert.rejects(verify({ ...KEYS, memCost: "13" }), keysError("mismatch", ALL));
});

test("作り手は崩れた塩・ハッシュと鍵の誤りを断り、誤りに値を入れない", () => {
  const cases = [
    { ...SAMPLE, salt: "" },
    { ...SAMPLE, salt: "bad salt!" },
    { ...SAMPLE, salt: "A".repeat(88) },
    { ...SAMPLE, hash: "" },
    { ...SAMPLE, hash: "bad hash!" },
    { ...SAMPLE, hash: SAMPLE.hash.slice(0, 40) },
  ];
  for (const source of cases) {
    assert.throws(
      () => makeFirebaseScryptHash(source, KEYS),
      (error: unknown) => {
        assert.ok(error instanceof Error && !(error instanceof FirebaseScryptKeysError));
        for (const value of [source.salt, source.hash]) assert.ok(value === "" || !error.message.includes(value));
        return true;
      },
    );
  }
  assert.throws(() => makeFirebaseScryptHash(SAMPLE, { ...KEYS, signerKey: "" }), keysError("missing", ["SIGNER_KEY"]));
});

test("鍵の確かめ: 同じなら書き方が違っても null。空・読めない・違う物は、その env の名前だけを言う", () => {
  const urlKeys = { signerKey: toUrlForm(KEYS.signerKey), saltSeparator: toUrlForm(KEYS.saltSeparator), rounds: 8, memCost: 14 };
  assert.equal(firebaseScryptKeysProblem(KEYS), null);
  assert.equal(firebaseScryptKeysProblem(KEYS, urlKeys), null);
  keysError("missing", ["SIGNER_KEY"])(firebaseScryptKeysProblem({ ...KEYS, signerKey: "" }, KEYS));
  keysError("broken", ["ROUNDS"])(firebaseScryptKeysProblem({ ...KEYS, rounds: "9" }, KEYS));
  keysError("mismatch", ["SIGNER_KEY"])(firebaseScryptKeysProblem(KEYS, OTHER_KEYS));
  keysError("mismatch", ["MEM_COST"])(firebaseScryptKeysProblem({ ...KEYS, memCost: "13" }, KEYS));
});
