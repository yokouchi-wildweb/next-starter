// src/domains/core/auth/services/server/verificationLinks/links.test.ts
// 確かめのリンク(偽物の表・時計・送り口、DB・メール不要)
// 実行: pnpm test src/domains/core/auth/services/server/verificationLinks/links.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

import { createVerificationLinks, INVALID_LINK_CODE, LinkResendTooSoonError } from "./links";
import type { LinkRecord, VerificationLinkStore } from "./store";

type Row = LinkRecord & { createdAt: Date; usedAt: Date | null };

function setup(options: { failSend?: boolean; emailAllowed?: boolean } = {}) {
  let clock = new Date("2026-12-03T00:00:00Z");
  const rows: Row[] = [];
  const sent: Array<{ kind: string; email: string; url: string; context: unknown }> = [];
  let tokenSeq = 0;
  const store: VerificationLinkStore = {
    async newestCreatedAt(kind, email) {
      const mine = rows.filter((r) => r.kind === kind && r.email === email).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return mine[0]?.createdAt ?? null;
    },
    async voidLive(kind, email, now) {
      for (const r of rows) if (r.kind === kind && r.email === email && !r.usedAt && r.expiresAt > now) r.usedAt = now;
    },
    async insert(record, now) {
      rows.push({ ...record, createdAt: now, usedAt: null });
    },
    async remove(tokenHash) {
      const i = rows.findIndex((r) => r.tokenHash === tokenHash);
      if (i >= 0) rows.splice(i, 1);
    },
    async consume(tokenHash, kind, now) {
      const r = rows.find((row) => row.tokenHash === tokenHash && row.kind === kind && !row.usedAt && row.expiresAt > now);
      if (!r) return null;
      r.usedAt = now;
      return { email: r.email, userId: r.userId, context: r.context };
    },
  };
  const links = createVerificationLinks({
    store,
    config: () => ({ ttlMinutes: 60, resendGapSeconds: 60, perEmail: { windowSeconds: 3600, limit: 5 } }),
    countEmail: async () => options.emailAllowed ?? true,
    send: async (input) => {
      if (options.failSend) throw new Error("smtp down");
      sent.push(input);
    },
    baseUrl: () => "https://app.example/",
    newToken: () => `tok${++tokenSeq}`,
    hashToken: (token) => `h(${token})`,
    transaction: (fn) => fn(undefined),
    now: () => clock,
  });
  const advance = (seconds: number) => {
    clock = new Date(clock.getTime() + seconds * 1000);
  };
  return { links, rows, sent, advance };
}

const signupContext = { entry: "signup" as const, destination: "/mypage", invite: null };

test("送る: 宛先を正規化し、値はハッシュだけを書き、リンクは /auth/continue?t=&k=、寿命は 60 分", async () => {
  const { links, rows, sent } = setup();
  const { expiresAt } = await links.issueLink({ kind: "signup", email: " Taro@Example.com ", context: signupContext });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.email, "taro@example.com");
  assert.equal(rows[0]?.tokenHash, "h(tok1)");
  assert.equal(expiresAt.toISOString(), "2026-12-03T01:00:00.000Z");
  assert.equal(sent[0]?.url, "https://app.example/auth/continue?t=tok1&k=signup");
  assert.equal(sent[0]?.email, "taro@example.com");
});

test("送り直し: 60 秒の内は 429(あと何秒)、過ぎれば送り前のリンクは使えない", async () => {
  const { links, advance } = setup();
  await links.issueLink({ kind: "signup", email: "a@example.com", context: signupContext });
  advance(20);
  await assert.rejects(
    () => links.issueLink({ kind: "signup", email: "a@example.com", context: signupContext }),
    (error: unknown) => error instanceof LinkResendTooSoonError && error.status === 429 && error.retryAfterSeconds === 40,
  );
  advance(41);
  await links.issueLink({ kind: "signup", email: "a@example.com", context: signupContext });
  await assert.rejects(() => links.consumeLink("tok1", "signup"), (e: unknown) => e instanceof DomainError && e.code === INVALID_LINK_CODE);
  const consumed = await links.consumeLink("tok2", "signup");
  assert.deepEqual(consumed, { kind: "signup", email: "a@example.com", userId: null, context: signupContext });
});

test("使う: 1 回だけ。種類違い・期限切れ・空は同じ誤り", async () => {
  const { links, advance } = setup();
  await links.issueLink({ kind: "reset", email: "b@example.com", userId: "u1", context: { destination: null } });
  await assert.rejects(() => links.consumeLink("tok1", "signup"), (e: unknown) => e instanceof DomainError && e.code === INVALID_LINK_CODE);
  const first = await links.consumeLink("tok1", "reset");
  assert.equal(first.userId, "u1");
  await assert.rejects(() => links.consumeLink("tok1", "reset"), (e: unknown) => e instanceof DomainError && e.code === INVALID_LINK_CODE);
  await assert.rejects(() => links.consumeLink("", "reset"), (e: unknown) => e instanceof DomainError && e.code === INVALID_LINK_CODE);

  advance(61);
  await links.issueLink({ kind: "reset", email: "b@example.com", context: { destination: null } });
  advance(3601);
  await assert.rejects(() => links.consumeLink("tok2", "reset"), (e: unknown) => e instanceof DomainError && e.code === INVALID_LINK_CODE);
});

test("宛先ごとの回数を超えたら 429 で書かない・送れなければ行を消して 500(すぐ送り直せる)", async () => {
  const limited = setup({ emailAllowed: false });
  await assert.rejects(
    () => limited.links.issueLink({ kind: "signup", email: "c@example.com", context: signupContext }),
    (e: unknown) => e instanceof DomainError && e.status === 429 && e.code === "link_email_limited",
  );
  assert.equal(limited.rows.length, 0);

  const failing = setup({ failSend: true });
  await assert.rejects(
    () => failing.links.issueLink({ kind: "signup", email: "c@example.com", context: signupContext }),
    (e: unknown) => e instanceof DomainError && e.status === 500,
  );
  assert.equal(failing.rows.length, 0);
});

test("空のメールは 400", async () => {
  const { links } = setup();
  await assert.rejects(() => links.issueLink({ kind: "signup", email: "  ", context: signupContext }), (e: unknown) => e instanceof DomainError && e.status === 400);
});
