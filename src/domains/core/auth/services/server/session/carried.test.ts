// src/domains/core/auth/services/server/session/carried.test.ts
//
// トークンが運ぶ値(auth.sessionClaims)の読み書きの検査(DB・秘密鍵なし)。
// - 新しいクレームの無いトークン(この形より前に出した物)も TokenPayloadSchema が受け、強さ不明(authTime null・手段なし・身元なし)になる
// - 書いたクレームを読むと同じ値に戻る。身元の無い道は idn を書かない
// - 口 auth の照合の結果から作る値(時刻・手段・身元 = iss と id)
// 実行: pnpm test src/domains/core/auth/services/server/session/carried.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  TokenPayloadSchema,
  UNKNOWN_CARRIED,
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

test("古いトークン(新しいクレームなし)も受け、強さ不明として読む", () => {
  const parsed = TokenPayloadSchema.parse(base);
  assert.deepEqual(carriedFromPayload(parsed), UNKNOWN_CARRIED);
  // 古い列のクレーム(providerType・providerUid)を持つ前のトークンも読める(欄は落とす)
  assert.equal("providerType" in parsed, false);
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
  assert.deepEqual(carriedToClaims(UNKNOWN_CARRIED), {});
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
  assert.deepEqual(carriedOfVerifiedCredential({ ...verified, authTime: null, method: null }).methods, []);
});
