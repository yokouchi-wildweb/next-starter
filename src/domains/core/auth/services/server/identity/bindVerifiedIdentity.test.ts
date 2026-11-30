// src/domains/core/auth/services/server/identity/bindVerifiedIdentity.test.ts
//
// 確かめた身元 → 利用者(bindVerifiedIdentity・trustSystemIdentity)の検査(DB なし)。
// - 身元(iss と accountId)で引く: 今の列への読み替えは issuerReading
// - 居ない → null / 居る → 結んだ利用者(秘匿カラムは null)と照合の資格からの運ぶ値
// - 失効の境目: 境目があって認証時刻が前・無い → 401、境目と同じ秒・後・境目なし → 通す
// - 作り手の物だけが isBoundIdentity。形を真似た物は false。システムの信頼は強さ不明
// 実行: pnpm test src/domains/core/auth/services/server/identity/bindVerifiedIdentity.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

import { UNKNOWN_CARRIED } from "@/domains/core/auth/entities/session";
import { DomainError } from "@/lib/errors";

let row: Record<string, unknown> | null = null;
const lookups: string[] = [];
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    userService: {
      findByProviderUid: async (providerTypes: readonly string[], providerUid: string) => {
        lookups.push(`${providerTypes.includes("email") && providerTypes.includes("google.com") ? "firebase" : providerTypes.join("|")}:${providerUid}`);
        return row;
      },
    },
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
  // Firebase の iss は Firebase が持つ provider_type 全部の並びで引く(./issuerReading.ts)
  assert.deepEqual(lookups, ["firebase:fb-uid"]);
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

test("作り手の物だけ: 形を真似た物は false、システムの信頼は強さ不明", () => {
  const { localPassword: _x, ...plain } = user(null);
  const trusted = m.trustSystemIdentity(plain as never, { reason: "demo" });
  assert.ok(m.isBoundIdentity(trusted));
  assert.equal(trusted.trust, "system");
  assert.deepEqual(trusted.carried, UNKNOWN_CARRIED);
  assert.equal(m.isBoundIdentity({ user: plain, carried: UNKNOWN_CARRIED, trust: "system" }), false);
  assert.equal(m.isBoundIdentity({ ...trusted }), false, "写しも作り手の物ではない");
});
