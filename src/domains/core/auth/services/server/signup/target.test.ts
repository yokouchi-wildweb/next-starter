// src/domains/core/auth/services/server/signup/target.test.ts
// 登録の相手の判断(偽物の読み口、DB 不要): 身元つき・メールの券、本登録済み 409・退会者(戻す / 断る、前の名前は使わない D124)・古い仮の行・新規・
// 管理者が削除した利用者のメール・身元 = 403 email_unavailable(D122。続ける・フォームを見せる・送信・外部の提供元の戻りが同じ判断を通る)
// 実行: pnpm test src/domains/core/auth/services/server/signup/target.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const config = {
  withdrawn: "rejoin",
  withdrawnRefusal: { message: "退会済みのため利用できません。", contactPath: "/support" as string | null },
  signup: { texts: { emailUnavailable: "このメールアドレスはご利用いただけません" } },
  login: { texts: { accountUnavailable: "このアカウントは利用できません" } },
};
mock.module("../../../config", { namedExports: { authConfig: config } });

let resolve: ReturnType<typeof import("./target").createResolveSignupTarget>;
before(async () => {
  const { createResolveSignupTarget } = await import("./target");
  resolve = createResolveSignupTarget({
    findIdentityWithUser: (async () => (state.identityUser ? { user: state.identityUser, identityId: "idn-1" } : null)) as never,
    findAccountsByEmail: (async () => state.hit) as never,
  });
});

type Hit = Awaited<ReturnType<typeof import("../duplicates").findAccountsByEmail>>;
const none: Hit = { registered: false, means: "none", providers: [], withdrawn: false, unavailable: false, userId: null, returning: null };
const state = { identityUser: null as { id: string; status: string; name: string; deletedAt?: Date | null } | null, hit: none };
beforeEach(() => {
  config.withdrawn = "rejoin";
  state.identityUser = null;
  state.hit = none;
});

const providers = [{ name: "line", issuer: "https://access.line.me", label: "LINE" }];
const identity = { issuer: "https://access.line.me", subject: "U1" };
const codeOf = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;

test("メールの券: 居なければ新規、本登録済みは 409(当たった人の手段)", async () => {
  assert.deepEqual(await resolve({ email: "a@example.com", identity: null, providers }), { kind: "new" });
  state.hit = { ...none, registered: true, means: "providers", providers: [{ name: "line", label: "LINE" }], userId: "u1" };
  await assert.rejects(resolve({ email: "a@example.com", identity: null, providers }), (error: unknown) =>
    codeOf("already_registered")(error) && JSON.stringify((error as DomainError).details) === JSON.stringify({ means: "providers", providers: [{ name: "line", label: "LINE" }] }),
  );
});

test("管理者が削除した利用者のメール(送信・続ける・外部の戻りのメール)は 403 email_unavailable + 問い合わせの道、戻さない", async () => {
  state.hit = { ...none, unavailable: true, userId: "u9" };
  for (const ticketIdentity of [null, identity]) {
    await assert.rejects(resolve({ email: "a@example.com", identity: ticketIdentity, providers }), (error: unknown) =>
      codeOf("email_unavailable")(error) &&
      (error as DomainError).status === 403 &&
      (error as DomainError).message === "このメールアドレスはご利用いただけません" &&
      JSON.stringify((error as DomainError).details) === JSON.stringify({ contactPath: "/support" }),
    );
  }
});

test("管理者が削除した利用者の身元(外部の提供元の戻り)は退会者でも 403 email_unavailable", async () => {
  state.identityUser = { id: "u8", status: "withdrawn", name: "はなこ", deletedAt: new Date("2026-12-01T00:00:00Z") };
  await assert.rejects(resolve({ email: "a@example.com", identity, providers }), codeOf("email_unavailable"));
});

test("メールの券: 退会者は同じ id に戻す(前の名前は運ばない)・refuse は 403、古い仮の行は断らずに戻す", async () => {
  state.hit = { ...none, withdrawn: true, userId: "u2", returning: { userId: "u2", status: "withdrawn" } };
  assert.deepEqual(await resolve({ email: "a@example.com", identity: null, providers }), { kind: "return", userId: "u2", status: "withdrawn" });
  config.withdrawn = "refuse";
  await assert.rejects(resolve({ email: "a@example.com", identity: null, providers }), codeOf("withdrawn_refused"));
  state.hit = { ...none, userId: "u3", returning: { userId: "u3", status: "pending" } };
  assert.equal((await resolve({ email: "a@example.com", identity: null, providers })).kind, "return");
});

test("身元つきの券: 身元の利用者が退会者なら戻す・本登録済みは 409、身元が無ければメールで確かめる", async () => {
  state.identityUser = { id: "u4", status: "withdrawn", name: "はなこ" };
  assert.deepEqual(await resolve({ email: "a@example.com", identity, providers }), { kind: "return", userId: "u4", status: "withdrawn" });
  state.identityUser = { id: "u4", status: "active", name: "はなこ" };
  await assert.rejects(resolve({ email: "a@example.com", identity, providers }), codeOf("already_registered"));
  state.identityUser = null;
  state.hit = { ...none, withdrawn: true, userId: "u5", returning: { userId: "u5", status: "withdrawn" } };
  assert.equal((await resolve({ email: "a@example.com", identity, providers })).kind, "return", "新しい身元のメールが退会者のもの = その人に戻す");
});
