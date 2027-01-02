// 配信停止の判定の検査(D35)
// - 好み: 取引(transactional)と required は見ない。'*' のカテゴリー・送信チャンネルは全部に当たる。
//   種別まるごとの行(kind X、'*' '*')は種別 X の連絡の全カテゴリー・全送信チャンネルに当たり、ほかの種別には当たらない(和、D71)
// - 宛先の停止: required でない連絡は hard_bounce・complaint・manual にいつも従い、one_click は範囲がカテゴリーか '*' の時だけ。
//   required は hard_bounce だけ
// - 宛先が複数なら止めた宛先だけ外し、残りが無ければ suppression
// - 宣伝のメール(D229): 門が閉 → promotion_closed、開 → 同意の無い人・利用者の無い宛先 → promotion_consent。required でも越えない、
//   promotion 以外は読まない、メール以外の経路は通る
// 実行: pnpm test src/domains/core/messaging/services/server/sendMessage/stops.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { checkStops, hashAddress, honoursPreferences, type StopContext } from "./stops";
import { createDeps, createMemoryStore, createTestChannel } from "./testHelpers";

const marketing: StopContext = { kind: "promotion", required: false, category: "news" };
const transactional: StopContext = { kind: "transactional", required: false, category: "account" };
const required: StopContext = { kind: "transactional", required: true, category: "account" };
const target = (userId: string | null, addresses: string[], channel = "email") => ({
  recipientKey: userId ? `user:${userId}` : `addr:${hashAddress(addresses[0])}`,
  userId,
  channel,
  addresses,
});

function setup() {
  const store = createMemoryStore();
  return { store, deps: createDeps({ store }) };
}

test("好みに従う連絡か", () => {
  assert.equal(honoursPreferences(marketing), true);
  assert.equal(honoursPreferences({ ...marketing, kind: "activity" }), true);
  assert.equal(honoursPreferences(transactional), false);
  assert.equal(honoursPreferences({ ...marketing, required: true }), false);
});

test("好み: カテゴリー × 送信チャンネル、'*' は全部、取引と required は見ない", async () => {
  const { store, deps } = setup();
  store.preferences.push(
    { userId: "u1", category: "news", channel: "email" },
    { userId: "u2", category: "*", channel: "email" },
    { userId: "u3", category: "news", channel: "*" },
    { userId: "u4", category: "other", channel: "email" },
  );
  const targets = ["u1", "u2", "u3", "u4"].map((id) => target(id, [`${id}@x.test`]));
  assert.deepEqual(
    (await checkStops(deps, marketing, targets)).map((v) => (v.stopped ? v.reason : "ok")),
    ["preference", "preference", "preference", "ok"],
  );
  assert.deepEqual(
    (await checkStops(deps, transactional, targets)).map((v) => v.stopped),
    [false, false, false, false],
  );
});

test("好み: 種別まるごとの行は同じ種別の連絡だけを全送信チャンネルで止める", async () => {
  const { store, deps } = setup();
  store.preferences.push(
    { userId: "u1", category: "*", channel: "*", kind: "promotion" },
    { userId: "u2", category: "*", channel: "*", kind: "activity" },
  );
  const targets = [target("u1", ["a@x.test"]), target("u1", ["a"], "inApp"), target("u2", ["b@x.test"])];
  assert.deepEqual((await checkStops(deps, marketing, targets)).map((v) => v.stopped), [true, true, false]);
  assert.deepEqual(
    (await checkStops(deps, { ...marketing, kind: "activity", category: "likes" }, targets)).map((v) => v.stopped),
    [false, false, true],
  );
});

test("宛先の停止: 理由と範囲、required は hard_bounce だけ", async () => {
  const { store, deps } = setup();
  const add = (address: string, reason: string, scope = "*") =>
    store.suppressions.push({ channel: "email", addressHash: hashAddress(address), reason, scope });
  add("bounce@x.test", "hard_bounce");
  add("complaint@x.test", "complaint");
  add("manual@x.test", "manual");
  add("oneclick-news@x.test", "one_click", "news");
  add("oneclick-other@x.test", "one_click", "other");
  add("oneclick-all@x.test", "one_click", "*");
  const addresses = [
    "bounce@x.test",
    "complaint@x.test",
    "manual@x.test",
    "oneclick-news@x.test",
    "oneclick-other@x.test",
    "oneclick-all@x.test",
  ];
  const targets = addresses.map((address) => target(null, [address]));
  const verdicts = (ctx: StopContext) =>
    checkStops(deps, ctx, targets).then((list) => list.map((v) => (v.stopped ? v.reason : "ok")));
  assert.deepEqual(await verdicts(marketing), ["suppression", "suppression", "suppression", "suppression", "ok", "suppression"]);
  assert.deepEqual(await verdicts(transactional), ["suppression", "suppression", "suppression", "ok", "ok", "suppression"]);
  assert.deepEqual(await verdicts(required), ["suppression", "ok", "ok", "ok", "ok", "ok"]);
  // 宛先は正規化して照らす
  assert.equal((await checkStops(deps, marketing, [target(null, ["  BOUNCE@x.test "])]))[0].stopped, true);
});

test("宛先が複数なら止めた宛先だけ外す", async () => {
  const { store, deps } = setup();
  store.suppressions.push({ channel: "email", addressHash: hashAddress("a@x.test"), reason: "hard_bounce", scope: "*" });
  const [verdict] = await checkStops(deps, marketing, [target("u1", ["a@x.test", "b@x.test"])]);
  assert.deepEqual(verdict, { stopped: false, addresses: ["b@x.test"] });
});

// 宣伝のメール(D229): 種別の性質 consentRequired × 送信チャンネルの性質 promotionConsent だけ、好み・宛先の停止より先に独立に確かめる
function promotionSetup(open: boolean, granted: string[]) {
  const store = createMemoryStore();
  const asked: string[][] = [];
  const deps = createDeps({
    store,
    channels: {
      email: { ...createTestChannel("email"), promotionConsent: true },
      inApp: createTestChannel("inApp"),
    },
    promotionEmail: {
      open: () => open,
      grantedUserIds: async (userIds) => {
        asked.push([...userIds]);
        return new Set(userIds.filter((id) => granted.includes(id)));
      },
    },
  });
  return { store, deps, asked };
}

test("宣伝 × 宣伝を送れない送信チャンネル: 同意が在っても required でも promotion_refused。宣伝でない種別は通る", async () => {
  const { deps, asked } = promotionSetup(true, ["u1"]);
  const withSms = { ...deps, channels: { ...deps.channels, sms: { ...createTestChannel("sms"), refusesPromotion: true as const, promotionConsent: true } } };
  const sms = target("u1", ["+15005550006"], "sms");
  for (const context of [marketing, { ...marketing, required: true }]) {
    assert.deepEqual(await checkStops(withSms, context, [sms, target("u1", ["a@x"])]), [
      { stopped: true, reason: "promotion_refused" },
      { stopped: false, addresses: ["a@x"] },
    ]);
  }
  assert.deepEqual(asked, [["u1"], ["u1"]], "止めた物の同意は読まない");
  assert.deepEqual(await checkStops(withSms, { kind: "announcement", required: false, category: "news" }, [sms]), [
    { stopped: false, addresses: ["+15005550006"] },
  ]);
});

test("宣伝のメール: 門が閉ならメールの計画は全部 promotion_closed、お知らせは通る、同意は読まない", async () => {
  const { deps, asked } = promotionSetup(false, ["u1"]);
  const verdicts = await checkStops(deps, marketing, [target("u1", ["a@x"]), target("u1", ["in"], "inApp")]);
  assert.deepEqual(verdicts, [
    { stopped: true, reason: "promotion_closed" },
    { stopped: false, addresses: ["in"] },
  ]);
  assert.deepEqual(asked, []);
});

test("宣伝のメール: 門が開なら同意(granted)の人だけ通り、同意は 1 回でまとめて引く", async () => {
  const { deps, asked } = promotionSetup(true, ["u1"]);
  const verdicts = await checkStops(deps, marketing, [target("u1", ["a@x"]), target("u2", ["b@x"]), target("u2", ["in"], "inApp")]);
  assert.deepEqual(verdicts, [
    { stopped: false, addresses: ["a@x"] },
    { stopped: true, reason: "promotion_consent" },
    { stopped: false, addresses: ["in"] },
  ]);
  assert.deepEqual(asked, [["u1", "u2"]]);
});

test("宣伝のメール: required でも越えない(閉・同意なし)", async () => {
  const requiredPromotion: StopContext = { ...marketing, required: true };
  assert.deepEqual(await checkStops(promotionSetup(false, ["u1"]).deps, requiredPromotion, [target("u1", ["a@x"])]), [
    { stopped: true, reason: "promotion_closed" },
  ]);
  assert.deepEqual(await checkStops(promotionSetup(true, []).deps, requiredPromotion, [target("u1", ["a@x"])]), [
    { stopped: true, reason: "promotion_consent" },
  ]);
});

test("宣伝のメール: 利用者の無い宛先(addr:)は同意を持てないので止める", async () => {
  const { deps, asked } = promotionSetup(true, ["u1"]);
  assert.deepEqual(await checkStops(deps, marketing, [target(null, ["c@x"])]), [{ stopped: true, reason: "promotion_consent" }]);
  assert.deepEqual(asked, []);
});

test("宣伝のメール: promotion 以外の種別は門も同意も読まない", async () => {
  const { deps, asked } = promotionSetup(false, []);
  assert.deepEqual(await checkStops(deps, transactional, [target("u1", ["a@x"])]), [{ stopped: false, addresses: ["a@x"] }]);
  assert.deepEqual(await checkStops(deps, { ...marketing, kind: "activity" }, [target("u1", ["a@x"])]), [
    { stopped: false, addresses: ["a@x"] },
  ]);
  assert.deepEqual(asked, []);
});

test("宣伝のメール: 同意があっても好みと宛先の停止は今どおり当たる", async () => {
  const { store, deps } = promotionSetup(true, ["u1", "u2"]);
  store.preferences.push({ userId: "u1", category: "news", channel: "email" });
  store.suppressions.push({ channel: "email", addressHash: hashAddress("b@x"), reason: "manual", scope: "*" });
  assert.deepEqual(await checkStops(deps, marketing, [target("u1", ["a@x"]), target("u2", ["b@x"])]), [
    { stopped: true, reason: "preference" },
    { stopped: true, reason: "suppression" },
  ]);
});
