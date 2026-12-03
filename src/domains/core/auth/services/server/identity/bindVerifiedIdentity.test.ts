// src/domains/core/auth/services/server/identity/bindVerifiedIdentity.test.ts
//
// 確かめた身元 → 利用者(bindVerifiedIdentity・trustSystemIdentity)の検査(DB なし)。
// - 身元(iss と accountId)で身元の表 auth_identities を引き、その user_id の行(表の読み書きは偽物)
// - 居ない → null / 居る → 結んだ利用者(秘匿カラムは null)と照合の資格からの運ぶ値 / login の許可が無い → 403(D54 (5) D100)
// - 失効の境目: 境目があって認証時刻が前・無い → 401、境目と同じ秒・後・境目なし → 通す
// - 作り手の物だけが isBoundIdentity。形を真似た物は false。システムの信頼は強さ不明
// 実行: pnpm test src/domains/core/auth/services/server/identity/bindVerifiedIdentity.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

let row: Record<string, unknown> | null = null;
let hasLoginGrant = true;
const lookups: string[] = [];
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findIdentityUser: async (userId: string) => {
        lookups.push(`user:${userId}`);
        return row;
      },
    },
  },
});
mock.module("../connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async (key: { issuer: string; subject: string }) => {
      lookups.push(`identity:${key.issuer}:${key.subject}`);
      return row ? { id: "idn-1", user_id: row.id } : null;
    },
    findGrant: async (identityId: string, use: string) => {
      lookups.push(`grant:${identityId}:${use}`);
      return hasLoginGrant ? { id: "g-1" } : null;
    },
    linkIdentity: async () => ({ id: "idn-1" }),
    ensureLoginGrant: async () => {},
  },
});

let m: typeof import("./index");
before(async () => {
  m = await import("./index");
});

const BOUNDARY = new Date("2026-11-30T00:00:00Z");
const BOUNDARY_S = Math.floor(BOUNDARY.getTime() / 1000);
const user = (sessionsInvalidatedAt: Date | null) => ({
  id: "019a0000-0000-7000-8000-000000000001",
  role: "user",
  status: "active",
  isDemo: false,
  providerType: "email",
  providerUid: "fb-uid",
  name: "はなこ",
  localPassword: "secret-hash",
  sessionsInvalidatedAt,
});
const verified = (authTime: number | null) => ({
  accountId: "fb-uid",
  email: "a@example.test",
  phoneNumber: null,
  authTime,
  issuer: "https://securetoken.google.com/demo-project",
  method: "link" as const,
});

test("居ない → null(呼び手が 404・400・作るを決める)", async () => {
  row = null;
  lookups.length = 0;
  assert.equal(await m.bindVerifiedIdentity(verified(BOUNDARY_S)), null);
  // 身元の表を照合したトークンの iss と uid で引く(古い列は読まない)
  assert.deepEqual(lookups, ["identity:https://securetoken.google.com/demo-project:fb-uid"]);
});

test("身元は在るが login の許可が無い → 403(セッションを出さない)", async () => {
  row = user(null);
  hasLoginGrant = false;
  await assert.rejects(m.bindVerifiedIdentity(verified(BOUNDARY_S)), (e: unknown) => e instanceof DomainError && e.status === 403);
  hasLoginGrant = true;
});

test("居る → 結んだ利用者(秘匿カラムは null)と運ぶ値", async () => {
  row = user(null);
  const bound = await m.bindVerifiedIdentity(verified(BOUNDARY_S));
  assert.ok(bound && m.isBoundIdentity(bound));
  assert.equal(bound.trust, "verified");
  assert.equal(bound.user.localPassword, null);
  assert.deepEqual(bound.carried, {
    authTime: BOUNDARY_S,
    methods: ["link"],
    identity: { issuer: "https://securetoken.google.com/demo-project", subject: "fb-uid" },
  });
});

test("失効の境目: 前・時刻なしは 401、同じ秒・後・境目なしは通す", async () => {
  row = user(BOUNDARY);
  for (const authTime of [BOUNDARY_S - 1, null]) {
    await assert.rejects(
      m.bindVerifiedIdentity(verified(authTime)),
      (e: unknown) => e instanceof DomainError && e.status === 401,
      String(authTime),
    );
  }
  assert.ok(await m.bindVerifiedIdentity(verified(BOUNDARY_S)));
  assert.ok(await m.bindVerifiedIdentity(verified(BOUNDARY_S + 60)));
  row = user(null);
  assert.ok(await m.bindVerifiedIdentity(verified(null)));
});

test("作り手の物だけ: 形を真似た物は false、システムの信頼は今・token・身元なし", () => {
  const { localPassword: _x, ...plain } = user(null);
  const trusted = m.trustSystemIdentity(plain as never, { reason: "demo" });
  assert.ok(m.isBoundIdentity(trusted));
  assert.equal(trusted.trust, "system");
  assert.deepEqual(trusted.carried.methods, ["token"]);
  assert.equal(trusted.carried.identity, null);
  assert.equal(typeof trusted.carried.authTime, "number");
  assert.equal(m.isBoundIdentity({ user: plain, carried: trusted.carried, trust: "system" }), false);
  assert.equal(m.isBoundIdentity({ ...trusted }), false, "写しも作り手の物ではない");
});
