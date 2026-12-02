// ワンクリックの配信停止の記録の検査(DB は偽物)
// - user:<id> → 好みの行(カテゴリー × 送信チャンネル、source one_click)。何度届いても 1 行。利用者がいなければ何もしない
// - addr:<hash> → 宛先の停止(reason one_click、scope = カテゴリー)
// 実行: pnpm test src/domains/core/messaging/services/server/unsubscribe
import { test } from "node:test";
import assert from "node:assert/strict";

import { recordOneClickUnsubscribe, type OneClickStore } from "./recordOneClick";

function memory(users: string[], granted: string[] = []) {
  const preferences = new Set<string>();
  const suppressions = new Set<string>();
  const consented = new Set(granted);
  const withdrawals: { userId: string; source: string; dispatchId: string | null }[] = [];
  const origins: { sourceMessageKey: string | null; sourceDispatchId: string | null }[] = [];
  const store: OneClickStore = {
    async addPreference({ userId, category, channel, source, sourceMessageKey, sourceDispatchId }) {
      if (!users.includes(userId)) return false;
      preferences.add(`${userId}|${category}|${channel}|${source}`);
      origins.push({ sourceMessageKey, sourceDispatchId });
      return true;
    },
    async addSuppression({ channel, addressHash, scope, source, sourceMessageKey, sourceDispatchId }) {
      suppressions.add(`${channel}|${addressHash}|${scope}|${source}`);
      origins.push({ sourceMessageKey, sourceDispatchId });
    },
    // 宣伝のメール = カテゴリー promo × メール(本物は種別の性質 × 送信チャンネルの性質)
    isPromotionEmail: (category, channel) => category === "promo" && channel === "email",
    async withdrawPromotion(values) {
      if (!consented.delete(values.userId)) return false;
      withdrawals.push(values);
      return true;
    },
  };
  return { store, preferences, suppressions, origins, withdrawals };
}

test("利用者は好みの行を 1 つ(何度届いても同じ)", async () => {
  const { store, preferences, suppressions } = memory(["u-1"]);
  const payload = { recipientKey: "user:u-1", category: "marketing", channel: "email" };
  assert.deepEqual(await recordOneClickUnsubscribe(store, payload), { recorded: "preference" });
  await recordOneClickUnsubscribe(store, payload);
  assert.deepEqual([...preferences], ["u-1|marketing|email|one_click"]);
  assert.equal(suppressions.size, 0);
});

test("利用者がいなければ何もしない", async () => {
  const { store, preferences } = memory([]);
  assert.deepEqual(await recordOneClickUnsubscribe(store, { recipientKey: "user:gone", category: "marketing", channel: "email" }), {
    recorded: "none",
  });
  assert.equal(preferences.size, 0);
});

test("宛先だけの受信者は宛先の停止(scope = カテゴリー)", async () => {
  const { store, suppressions } = memory([]);
  const hash = "b".repeat(64);
  await recordOneClickUnsubscribe(store, { recipientKey: `addr:${hash}`, category: "activity", channel: "email", addressHash: hash });
  assert.deepEqual([...suppressions], [`email|${hash}|activity|one_click`]);
});

test("停止の行に連絡の鍵と送信の id を残す(前のトークンは null)", async () => {
  const { store, origins } = memory(["u-1"]);
  const dispatchId = "0b8e2c1d-3f4a-4b5c-9d6e-7f8a9b0c1d2e";
  await recordOneClickUnsubscribe(store, { recipientKey: "user:u-1", category: "marketing", channel: "email", messageKey: "shop.notice", dispatchId });
  const hash = "c".repeat(64);
  await recordOneClickUnsubscribe(store, { recipientKey: `addr:${hash}`, category: "activity", channel: "email", addressHash: hash, messageKey: "shop.notice", dispatchId });
  await recordOneClickUnsubscribe(store, { recipientKey: "user:u-1", category: "news", channel: "email" });
  assert.deepEqual(origins, [
    { sourceMessageKey: "shop.notice", sourceDispatchId: dispatchId },
    { sourceMessageKey: "shop.notice", sourceDispatchId: dispatchId },
    { sourceMessageKey: null, sourceDispatchId: null },
  ]);
});

test("宣伝のメールの利用者宛ては同意の取り下げ(好みの行は書かない)。入口と送信を残し、同意が無ければ何もしない", async () => {
  const { store, preferences, withdrawals } = memory(["u-1", "u-2"], ["u-1", "u-2"]);
  const dispatchId = "0b8e2c1d-3f4a-4b5c-9d6e-7f8a9b0c1d2e";
  const payload = { recipientKey: "user:u-1", category: "promo", channel: "email", dispatchId };
  assert.deepEqual(await recordOneClickUnsubscribe(store, payload), { recorded: "promotion_consent" });
  assert.deepEqual(await recordOneClickUnsubscribe(store, payload), { recorded: "none" });
  await recordOneClickUnsubscribe(store, { recipientKey: "user:u-2", category: "promo", channel: "email" }, "unsubscribe_page");
  assert.deepEqual(withdrawals, [
    { userId: "u-1", source: "one_click", dispatchId },
    { userId: "u-2", source: "unsubscribe_page", dispatchId: null },
  ]);
  assert.equal(preferences.size, 0);
});

test("宣伝のメールでない(ほかの経路・ほかのカテゴリー)は今のまま好みの行、宛先だけは宛先の停止", async () => {
  const { store, preferences, suppressions, withdrawals } = memory(["u-1"], ["u-1"]);
  assert.deepEqual(await recordOneClickUnsubscribe(store, { recipientKey: "user:u-1", category: "promo", channel: "line" }), { recorded: "preference" });
  assert.deepEqual(await recordOneClickUnsubscribe(store, { recipientKey: "user:u-1", category: "activity", channel: "email" }), { recorded: "preference" });
  const hash = "d".repeat(64);
  await recordOneClickUnsubscribe(store, { recipientKey: `addr:${hash}`, category: "promo", channel: "email", addressHash: hash });
  assert.deepEqual([...preferences], ["u-1|promo|line|one_click", "u-1|activity|email|one_click"]);
  assert.deepEqual([...suppressions], [`email|${hash}|promo|one_click`]);
  assert.equal(withdrawals.length, 0);
});
