// src/domains/core/phoneVerification/services/server/ownProviderAccount.test.ts
// 電話番号の証明が利用者自身のアカウントのものかの判定(DB・Firebase 不要)
// 実行: pnpm test src/domains/core/phoneVerification/services/server/ownProviderAccount.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { isOwnProviderAccount } from "./ownProviderAccount";

const FIREBASE = "https://securetoken.google.com/demo-project";
const base = { userId: "user-1", accountIdentity: { issuer: FIREBASE, subject: "firebase-uid-1" } };

test("(a) アプリのカスタムトークンのアカウント(uid = users.id)は身元の有無に依らず通す", () => {
  assert.equal(isOwnProviderAccount({ ...base, verified: { accountId: "user-1", issuer: FIREBASE }, identity: null }), true);
  assert.equal(
    isOwnProviderAccount({ ...base, verified: { accountId: "user-1", issuer: FIREBASE }, identity: { issuer: "https://access.line.me", subject: "line-1" } }),
    true,
  );
});

test("(b) 身元を運ぶトークン: 発行者と subject が同じなら通し、違えば断る(身元の表の身元には落ちない)", () => {
  const identity = { issuer: FIREBASE, subject: "firebase-uid-1" };
  assert.equal(isOwnProviderAccount({ ...base, verified: { accountId: "firebase-uid-1", issuer: FIREBASE }, identity }), true);
  assert.equal(isOwnProviderAccount({ ...base, verified: { accountId: "firebase-uid-1", issuer: "local" }, identity }), false);
  assert.equal(isOwnProviderAccount({ ...base, verified: { accountId: "other-uid", issuer: FIREBASE }, identity }), false);
});

test("(c) 身元を運ばないトークン: 証明の発行元でのその利用者の身元(身元の表)と同じなら通し、他人の uid・身元なしは断る", () => {
  assert.equal(isOwnProviderAccount({ ...base, verified: { accountId: "firebase-uid-1", issuer: FIREBASE }, identity: null }), true);
  assert.equal(isOwnProviderAccount({ ...base, verified: { accountId: "someone-else", issuer: FIREBASE }, identity: null }), false);
  assert.equal(isOwnProviderAccount({ ...base, accountIdentity: null, verified: { accountId: "firebase-uid-1", issuer: FIREBASE }, identity: null }), false);
});
