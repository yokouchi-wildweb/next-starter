// describeUnsubscribeTokenWith の検査(確認のページが見せる中身)。
// 実行: pnpm test src/domains/core/messaging/services/server/unsubscribe/describe.test.ts
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import type { MessageChannel } from "@/lib/messaging";

import { describeUnsubscribeTokenWith } from "./describe";
import { UNSUBSCRIBE_SECRET_ENV, signUnsubscribeToken } from "./token";

const USER = "user:3f1c2b9a-1d2e-4f50-8a9b-0c1d2e3f4a5b";
const saved = process.env[UNSUBSCRIBE_SECRET_ENV];
beforeEach(() => {
  process.env[UNSUBSCRIBE_SECRET_ENV] = "test-secret";
});
afterEach(() => {
  if (saved === undefined) delete process.env[UNSUBSCRIBE_SECRET_ENV];
  else process.env[UNSUBSCRIBE_SECRET_ENV] = saved;
});
const lists = {
  categories: {
    marketing: { label: "キャンペーン情報", kind: "promotion" as const },
    activity: { label: "アクティビティ", kind: "activity" as const },
  },
  channels: { email: { key: "email", label: "メール", promotionConsent: true } as MessageChannel },
};

test("正しいトークン → カテゴリーと送信チャンネルの表示名", () => {
  const token = signUnsubscribeToken({ recipientKey: USER, category: "marketing", channel: "email" });
  assert.deepEqual(describeUnsubscribeTokenWith(lists, token), {
    valid: true,
    categoryLabel: "キャンペーン情報",
    channelLabel: "メール",
    promotionEmail: true,
  });
});

test("受け口に無い鍵は鍵のまま", () => {
  const token = signUnsubscribeToken({ recipientKey: USER, category: "gone", channel: "line" });
  assert.deepEqual(describeUnsubscribeTokenWith(lists, token), { valid: true, categoryLabel: "gone", channelLabel: "line", promotionEmail: false });
});

test("無い・壊れた・別の鍵で署名したトークンは valid false", () => {
  assert.deepEqual(describeUnsubscribeTokenWith(lists, null), { valid: false });
  assert.deepEqual(describeUnsubscribeTokenWith(lists, "x.y"), { valid: false });
  const token = signUnsubscribeToken({ recipientKey: USER, category: "marketing", channel: "email" });
  process.env[UNSUBSCRIBE_SECRET_ENV] = "other";
  assert.deepEqual(describeUnsubscribeTokenWith(lists, token), { valid: false });
});

test("宣伝のメールの停止か: 利用者宛て × 宣伝の種別 × promotionConsent の経路だけ(D229)", () => {
  const of = (recipientKey: string, category: string) => {
    const description = describeUnsubscribeTokenWith(lists, signUnsubscribeToken({ recipientKey, category, channel: "email" }));
    return description.valid ? description.promotionEmail : null;
  };
  assert.equal(of(USER, "marketing"), true);
  assert.equal(of(USER, "activity"), false);
  assert.equal(of(`addr:${"a".repeat(64)}`, "marketing"), false);
});
