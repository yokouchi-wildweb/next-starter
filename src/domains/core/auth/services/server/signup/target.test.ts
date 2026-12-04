// src/domains/core/auth/services/server/signup/target.test.ts
// 登録の相手の判断(偽物の読み口、DB 不要): 身元つき・メールの券、本登録済み 409・退会者(戻す / 断る)・古い仮の行・新規
// 実行: pnpm test src/domains/core/auth/services/server/signup/target.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const config = { withdrawn: "rejoin", withdrawnRefusal: { message: "退会済みのため利用できません。", contactPath: null } };
mock.module("../../../config", { namedExports: { authConfig: config } });

let resolve: ReturnType<typeof import("./target").createResolveSignupTarget>;
before(async () => {
  const { createResolveSignupTarget } = await import("./target");
  resolve = createResolveSignupTarget({
    findIdentityWithUser: (async () => (state.identityUser ? { user: state.identityUser, identityId: "idn-1" } : null)) as never,
    findAccountsByEmail: (async () => state.hit) as never,
    nameOf: async () => "前の名前",
  });
});

type Hit = Awaited<ReturnType<typeof import("../duplicates").findAccountsByEmail>>;
const none: Hit = { registered: false, means: "none", providers: [], withdrawn: false, userId: null, returning: null };
const state = { identityUser: null as { id: string; status: string; name: string } | null, hit: none };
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

test("論理削除の行だけが持つアドレス: 券を開く時・本登録の送信の時に 409 already_registered(means none)、500 にしない・戻さない", async () => {
  // 重複の確かめは論理削除の行だけのアドレスを registered・means none で返す(../duplicates/findAccountsByEmail.test.ts)
  state.hit = { ...none, registered: true, userId: "u9" };
  for (const ticketIdentity of [null, identity]) {
    await assert.rejects(resolve({ email: "a@example.com", identity: ticketIdentity, providers }), (error: unknown) =>
      codeOf("already_registered")(error) &&
      (error as DomainError).status === 409 &&
      JSON.stringify((error as DomainError).details) === JSON.stringify({ means: "none", providers: [] }),
    );
  }
});

test("メールの券: 退会者は戻す(前の名前)・refuse は 403、古い仮の行は断らずに戻す", async () => {
  state.hit = { ...none, withdrawn: true, userId: "u2", returning: { userId: "u2", status: "withdrawn" } };
  assert.deepEqual(await resolve({ email: "a@example.com", identity: null, providers }), { kind: "return", userId: "u2", status: "withdrawn", previousName: "前の名前" });
  config.withdrawn = "refuse";
  await assert.rejects(resolve({ email: "a@example.com", identity: null, providers }), codeOf("withdrawn_refused"));
  state.hit = { ...none, userId: "u3", returning: { userId: "u3", status: "pending" } };
  assert.equal((await resolve({ email: "a@example.com", identity: null, providers })).kind, "return");
});

test("身元つきの券: 身元の利用者が退会者なら戻す・本登録済みは 409、身元が無ければメールで確かめる", async () => {
  state.identityUser = { id: "u4", status: "withdrawn", name: "はなこ" };
  assert.deepEqual(await resolve({ email: "a@example.com", identity, providers }), { kind: "return", userId: "u4", status: "withdrawn", previousName: "はなこ" });
  state.identityUser = { id: "u4", status: "active", name: "はなこ" };
  await assert.rejects(resolve({ email: "a@example.com", identity, providers }), codeOf("already_registered"));
  state.identityUser = null;
  state.hit = { ...none, withdrawn: true, userId: "u5", returning: { userId: "u5", status: "withdrawn" } };
  assert.equal((await resolve({ email: "a@example.com", identity, providers })).kind, "return", "新しい身元のメールが退会者のもの = その人に戻す");
});
