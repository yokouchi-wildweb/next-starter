// 宣伝のカテゴリーから、宣伝を送れない送信チャンネルを外す関数の検査
// 実行: pnpm test src/lib/messaging/promotionChannels.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { isPromotionRefused, promotionRefusalProblems, withoutPromotionRefusals, type MessageCategory } from "./index";

const channels = { email: {}, sms: { refusesPromotion: true as const } };
const category = (key: string, kind: MessageCategory["kind"], list: string[], defaultChannels?: string[]): MessageCategory => ({
  key,
  label: key,
  kind,
  channels: list,
  ...(defaultChannels ? { defaultChannels } : {}),
});

test("宣伝 × refusesPromotion だけが当たる(知らない種別・送信チャンネルは当たらない)", () => {
  assert.equal(isPromotionRefused(channels, "promotion", "sms"), true);
  for (const [kind, channel] of [["promotion", "email"], ["promotion", "push"], ["announcement", "sms"], ["transactional", "sms"], [null, "sms"]] as const) {
    assert.equal(isPromotionRefused(channels, kind, channel), false, `${kind} ${channel}`);
  }
});

test("宣伝のカテゴリーから外し、大事なお知らせのカテゴリーは元の物のまま", () => {
  const notice = category("notice", "announcement", ["email", "sms"], ["sms"]);
  const result = withoutPromotionRefusals(
    { notice, both: category("both", "promotion", ["email", "sms"], ["email", "sms"]), defaults: category("defaults", "promotion", ["email", "sms"], ["sms"]), only: category("only", "promotion", ["sms"]) },
    channels,
  );
  assert.equal(result.notice, notice);
  assert.deepEqual([result.both.channels, result.both.defaultChannels], [["email"], ["email"]]);
  assert.deepEqual([result.defaults.channels, result.defaults.defaultChannels], [["email"], undefined]);
  assert.deepEqual(result.only.channels, []);
});

test("誤りの文はカテゴリーごとに 1 つで、名前と外す物を言う", () => {
  const problems = promotionRefusalProblems({ a: category("a", "promotion", ["email", "sms"]), b: category("b", "direct", ["sms"]) }, channels);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /カテゴリー a: .*channels から sms を外す/);
});
