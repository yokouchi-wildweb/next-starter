// src/domains/core/auth/services/server/account/emailChange.test.ts
// メールアドレスの変更・登録(偽物の依存、DB 不要): 今と同じ 400・ほかの人が持つ 409(送る時・使う時)・初めての登録は知らせなし・変更は古いアドレスへ知らせ
// 実行: pnpm test src/domains/core/auth/services/server/account/emailChange.test.ts
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";
import { gmailMailboxOf } from "@/utils/gmailMailbox";

import { createEmailChange } from "./emailChange";

const state = {
  emails: new Map<string, string | null>(),
  holders: new Map<string, string[]>(),
  issued: [] as unknown[],
  link: { kind: "email_change" as const, email: "new@example.com", userId: "u1" as string | null, context: { destination: null as string | null } },
  written: [] as Array<[string, string]>,
  notified: [] as string[],
};

beforeEach(() => {
  state.emails = new Map([["u1", "old@example.com"]]);
  state.holders = new Map();
  state.issued = [];
  state.link = { kind: "email_change", email: "new@example.com", userId: "u1", context: { destination: null } };
  state.written = [];
  state.notified = [];
});

const service = createEmailChange({
  currentEmailOf: async (userId) => (state.emails.has(userId) ? state.emails.get(userId)! : undefined),
  // 本物(user の listBySameMailbox)と同じく、Gmail は箱の名前で引く
  holdersOf: async (email) => state.holders.get(gmailMailboxOf(email) ?? email) ?? [],
  issueLink: async (input) => {
    state.issued.push(input);
    return { expiresAt: new Date("2026-12-03T10:00:00Z") };
  },
  consumeLink: async () => state.link,
  writeEmail: async (userId, email) => {
    state.written.push([userId, email]);
  },
  notifyChanged: (oldEmail) => {
    state.notified.push(oldEmail);
  },
});

const codeOf = (code: string) => (error: unknown) => error instanceof DomainError && error.code === code;

test("送る: 正規化した新しいアドレスへ email_change のリンク(本人と行き先)", async () => {
  await service.requestEmailChange({ userId: "u1", email: " New@Example.com ", destination: "/mypage/account?x=1" });
  assert.deepEqual(state.issued, [
    { kind: "email_change", email: "new@example.com", userId: "u1", context: { destination: "/mypage/account?x=1" } },
  ]);
});

test("送る: 今と同じは 400 email_unchanged、ほかの人が持つは 409 email_taken(本人だけなら通す)", async () => {
  await assert.rejects(service.requestEmailChange({ userId: "u1", email: "OLD@example.com" }), codeOf("email_unchanged"));
  state.holders.set("new@example.com", ["u2"]);
  await assert.rejects(service.requestEmailChange({ userId: "u1", email: "new@example.com" }), codeOf("email_taken"));
  state.holders.set("new@example.com", ["u1"]);
  await service.requestEmailChange({ userId: "u1", email: "new@example.com" });
  assert.equal(state.issued.length, 1);
});

test("送る: メールの無い利用者も送れる(登録)、外の行き先は捨てる", async () => {
  state.emails.set("u1", null);
  await service.requestEmailChange({ userId: "u1", email: "new@example.com", destination: "https://evil.example/" });
  assert.deepEqual((state.issued[0] as { context: unknown }).context, { destination: null });
});

test("使う: 書き手でアドレスを書き、古いアドレスへ知らせ。行き先の既定はアカウント", async () => {
  const result = await service.confirmEmailChange({ token: "t" });
  assert.deepEqual(state.written, [["u1", "new@example.com"]]);
  assert.deepEqual(state.notified, ["old@example.com"]);
  assert.deepEqual(result, { email: "new@example.com", destination: "/mypage/account" });
});

test("使う: 初めての登録は知らせない", async () => {
  state.emails.set("u1", null);
  await service.confirmEmailChange({ token: "t" });
  assert.deepEqual(state.written, [["u1", "new@example.com"]]);
  assert.deepEqual(state.notified, []);
});

test("使う: その間にほかの人が持ったら 409 で書かない", async () => {
  state.holders.set("new@example.com", ["u2"]);
  await assert.rejects(service.confirmEmailChange({ token: "t" }), codeOf("email_taken"));
  assert.deepEqual(state.written, []);
  assert.deepEqual(state.notified, []);
});

test("Gmail の点違い: ほかの人の物は送る時も使う時も 409 email_taken", async () => {
  state.holders.set("abc", ["u2"]);
  await assert.rejects(service.requestEmailChange({ userId: "u1", email: "a.bc@gmail.com" }), codeOf("email_taken"));
  state.link = { ...state.link, email: "ab.c@googlemail.com" };
  await assert.rejects(service.confirmEmailChange({ token: "t" }), codeOf("email_taken"));
  assert.deepEqual([state.issued, state.written], [[], []]);
});

test("Gmail の点違い: 自分のアドレスの点違いへは変えられ、入力のまま書く", async () => {
  state.emails.set("u1", "abc@gmail.com");
  state.holders.set("abc", ["u1"]);
  await service.requestEmailChange({ userId: "u1", email: "A.bc@gmail.com" });
  assert.equal((state.issued[0] as { email: string }).email, "a.bc@gmail.com");
  state.link = { ...state.link, email: "a.bc@gmail.com" };
  await service.confirmEmailChange({ token: "t" });
  assert.deepEqual(state.written, [["u1", "a.bc@gmail.com"]]);
  assert.deepEqual(state.notified, ["abc@gmail.com"]);
});
