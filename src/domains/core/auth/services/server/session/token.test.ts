// src/domains/core/auth/services/server/session/token.test.ts
//
// セッションの検証と出し直しの検査(DB・秘密鍵なし)。
// - resolveSessionUserOutcome: 利用者は DB の現在値、運ぶ値は検証したトークンのクレームから(運ぶ値のクレームの無いトークンは利用者なし = ログインし直す、D105)
// - 失効の境目より前に出したトークンは利用者なし(退会から戻って active でも)、同じ秒は通る
// - refreshSession: 運ぶ値をそのまま写す、DB の値で署名、デモは短い期限(身元なし)
// 実行: pnpm test src/domains/core/auth/services/server/session/token.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const signed: Array<{ subject: string; claims: Record<string, unknown>; options: { maxAge: number } }> = [];
const cookies: Array<{ token: string; maxAge: number }> = [];
let tokenPayload: Record<string, unknown> | null = null;
let dbUser: Record<string, unknown> | null = null;

mock.module("@/lib/jwt", {
  namedExports: {
    SESSION_DEFAULT_MAX_AGE_SECONDS: 1000,
    verifyUserToken: async (_token: string, options: { claimsParser: (payload: Record<string, unknown>) => unknown }) => {
      if (!tokenPayload) return null;
      const claims = options.claimsParser(tokenPayload);
      return claims ? { claims } : null;
    },
    signUserToken: async (input: (typeof signed)[number]) => {
      signed.push(input);
      return { token: `token-${signed.length}`, expiresAt: new Date("2030-01-01T00:00:00Z") };
    },
  },
});
mock.module("@/domains/core/auth/services/server/session/issueSessionCookie", {
  namedExports: {
    issueSessionCookie: (input: { token: string; maxAge: number }) => {
      cookies.push({ token: input.token, maxAge: input.maxAge });
    },
  },
});
mock.module("@/domains/core/user/services/server/finders/findUserById", {
  namedExports: { findUserById: async () => dbUser },
});

let m: typeof import("./token");
before(async () => {
  m = await import("./token");
});

beforeEach(() => {
  signed.length = 0;
  cookies.length = 0;
});

const USER_ID = "019a0000-0000-7000-8000-000000000001";
const claims = {
  sub: USER_ID,
  role: "user",
  status: "active",
  isDemo: false,
  name: "古い名前",
  expiresAt: "2030-01-01T00:00:00.000Z",
  iat: 1_700_000_000,
};
const row = {
  id: USER_ID,
  role: "user",
  status: "active",
  isDemo: false,
  name: "今の名前",
  sessionsInvalidatedAt: null,
};
const carried = {
  authTime: 1_700_000_000,
  methods: ["link" as const],
  identity: { issuer: "https://securetoken.google.com/demo-project", subject: "fb-uid" },
};

test("検証: 利用者は DB の現在値、運ぶ値はトークンのクレーム(無いトークンは利用者なし)", async () => {
  dbUser = row;
  tokenPayload = { ...claims, auth_time: 1_700_000_000, amr: ["link"], idn: { iss: carried.identity.issuer, sub: "fb-uid" } };
  const outcome = await m.resolveSessionUserOutcome("t");
  assert.ok(!outcome.unavailable);
  assert.equal(outcome.user?.name, "今の名前");
  assert.deepEqual(outcome.carried, carried);

  tokenPayload = { ...claims };
  const withoutClaims = await m.resolveSessionUserOutcome("t");
  assert.ok(!withoutClaims.unavailable);
  assert.equal(withoutClaims.user, null);
});

test("検証: 退会から戻った人(active)でも、境目より前のトークンは利用者なし。同じ秒は通る", async () => {
  dbUser = { ...row, sessionsInvalidatedAt: new Date(claims.iat * 1000 + 900) };
  const token = { ...claims, auth_time: claims.iat, amr: ["link"], idn: { iss: carried.identity.issuer, sub: "fb-uid" } };
  tokenPayload = { ...token, iat: claims.iat - 1 };
  assert.deepEqual(await m.resolveSessionUserOutcome("t"), { user: null });
  tokenPayload = token;
  assert.equal((await m.resolveSessionUserOutcome("t")).user?.userId, USER_ID);
});

test("出し直し: 運ぶ値をそのまま写し、DB の値で署名する", async () => {
  const user = { userId: USER_ID, role: "user" as const, status: "active" as const, isDemo: false, name: "今の名前" };
  await m.refreshSession({} as never, { user, carried });
  assert.deepEqual(signed[0]?.claims, {
    role: "user",
    status: "active",
    isDemo: false,
    name: "今の名前",
    auth_time: 1_700_000_000,
    amr: ["link"],
    idn: { iss: carried.identity.issuer, sub: "fb-uid" },
  });
  assert.deepEqual(cookies[0], { token: "token-1", maxAge: 1000 });
});

test("出し直し: 身元の無い道(デモ)は idn を書かない、時刻・手段は写す", async () => {
  const user = { userId: USER_ID, role: "user" as const, status: "inactive" as const, isDemo: true, name: null };
  await m.refreshSession({} as never, { user, carried: { authTime: 1_700_000_500, methods: ["token"], identity: null } });
  const written = signed[0]?.claims ?? {};
  assert.equal(written.auth_time, 1_700_000_500);
  assert.deepEqual(written.amr, ["token"]);
  assert.equal("idn" in written, false);
  assert.equal(written.status, "inactive");
});
