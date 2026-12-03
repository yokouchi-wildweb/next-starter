// src/domains/core/auth/services/server/session/carried.test.ts
//
// トークンが運ぶ値(auth.sessionClaims)の読み書きの検査(DB・秘密鍵なし)。
// - 運ぶ値のクレーム(auth_time・amr・デモ以外の idn)の無いトークンは受けない(D105: 1 回ログインし直す)。旧 2 クレームは読まない
// - 書いたクレームを読むと同じ値に戻る。身元の無い道(デモ)は idn を書かない
// - 口 auth の照合の結果から作る値(時刻・手段・身元 = iss と id)
// 実行: pnpm test src/domains/core/auth/services/server/session/carried.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  TokenPayloadSchema,
  carriedFromPayload,
  carriedToClaims,
} from "@/domains/core/auth/entities/session";

import { carriedOfVerifiedCredential } from "./sessionToken";

const base = {
  sub: "019a0000-0000-7000-8000-000000000001",
  role: "user",
  status: "active",
  isDemo: false,
  providerType: "email",
  providerUid: "fb-uid",
  name: "はなこ",
  expiresAt: "2030-01-01T00:00:00.000Z",
  iat: 1_700_000_000,
};

const claims = { auth_time: 1_700_000_100, amr: ["pwd"], idn: { iss: "local", sub: "loc-1" } };

test("運ぶ値のクレームの無いトークンは受けない(デモだけ idn なしで通る)・旧 2 クレームは落とす", () => {
  assert.equal(TokenPayloadSchema.safeParse(base).success, false, "新しいクレームの無い古いトークン");
  assert.equal(TokenPayloadSchema.safeParse({ ...base, amr: ["pwd"], idn: claims.idn }).success, false, "auth_time が無い");
  assert.equal(TokenPayloadSchema.safeParse({ ...base, auth_time: 1, idn: claims.idn }).success, false, "amr が無い");
  assert.equal(TokenPayloadSchema.safeParse({ ...base, auth_time: 1, amr: ["pwd"] }).success, false, "デモでないのに idn が無い");
  assert.equal(TokenPayloadSchema.safeParse({ ...base, isDemo: true, auth_time: 1, amr: ["token"] }).success, true, "デモは idn なし");
  const parsed = TokenPayloadSchema.parse({ ...base, ...claims });
  assert.equal("providerType" in parsed, false);
  assert.equal("providerUid" in parsed, false);
});

test("書いたクレームを読むと同じ値。身元の無い道は idn を書かない", () => {
  const carried = {
    authTime: 1_700_000_100,
    methods: ["link" as const],
    identity: { issuer: "https://securetoken.google.com/demo-project", subject: "fb-uid" },
  };
  const claims = carriedToClaims(carried);
  assert.deepEqual(claims, { auth_time: 1_700_000_100, amr: ["link"], idn: { iss: "https://securetoken.google.com/demo-project", sub: "fb-uid" } });
  assert.deepEqual(carriedFromPayload(TokenPayloadSchema.parse({ ...base, ...claims })), carried);
  assert.deepEqual(carriedToClaims({ authTime: 5, methods: ["token"], identity: null }), { auth_time: 5, amr: ["token"] });
  assert.equal(TokenPayloadSchema.safeParse({ ...base, amr: ["firebase:password"] }).success, false, "知らない手段の名前は受けない");
});

test("照合の結果から: 時刻・手段・身元(iss と id)", () => {
  const verified = {
    accountId: "fb-uid",
    email: null,
    phoneNumber: null,
    authTime: 1_700_000_200,
    issuer: "https://securetoken.google.com/demo-project",
    method: "pwd" as const,
  };
  assert.deepEqual(carriedOfVerifiedCredential(verified), {
    authTime: 1_700_000_200,
    methods: ["pwd"],
    identity: { issuer: "https://securetoken.google.com/demo-project", subject: "fb-uid" },
  });
  // 時刻の無い資格は照合した今、手段が分からなければ空
  assert.deepEqual(carriedOfVerifiedCredential({ ...verified, authTime: null, method: null }, 1_700_000_300), {
    authTime: 1_700_000_300,
    methods: [],
    identity: { issuer: "https://securetoken.google.com/demo-project", subject: "fb-uid" },
  });
});
