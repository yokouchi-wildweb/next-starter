// src/lib/webTracking/consent.test.ts
//
// ブラウザの解析の関門の検査(業者不要)。
// 1. 関門の値と同意の組み合わせ 2. 既定と上書き 3. 区分ごとの同意の状態と購読
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

let consent: typeof import("./consent");
let config: typeof import("./config").webTrackingConfig;
before(async () => {
  consent = await import("./consent");
  ({ webTrackingConfig: config } = await import("./config"));
});

beforeEach(() => {
  consent.setWebTrackingConsent({ measurement: "unknown", ads: "unknown", recording: "unknown" });
  Object.assign(config, { measurement: "off", ads: "off", recording: "off" });
});

test("decideWebTrackingAllowed: off は同意があっても送らない、always は待たない、consent は granted だけ", () => {
  const table = { off: [false, false, false], consent: [true, false, false], always: [true, true, true] } as const;
  for (const rule of ["off", "consent", "always"] as const) {
    const answers = (["granted", "denied", "unknown"] as const).map((c) => consent.decideWebTrackingAllowed(rule, c));
    assert.deepEqual(answers, table[rule], rule);
  }
});

// 上流の既定は compose({}) で見る(読み込んだ設定は fork の上書きで変わる)
test("既定は 3 区分とも off、上書きは書いた区分だけ変わり、鍵の引数の名前は足される", async () => {
  const { webTrackingConfigDef } = await import("./config");
  const secretParams = ["t", "token", "code"];
  assert.deepEqual(webTrackingConfigDef.compose({}), { measurement: "off", ads: "off", recording: "off", secretParams });
  assert.deepEqual(webTrackingConfigDef.compose({ measurement: "consent", secretParams: ["pin"] }), {
    measurement: "consent",
    ads: "off",
    recording: "off",
    secretParams: [...secretParams, "pin"],
  });
});

test("isWebTrackingAllowed は区分ごとに答える(ほかの区分の同意で開かない)", () => {
  Object.assign(config, { measurement: "consent", ads: "consent", recording: "always" });
  consent.setWebTrackingConsent({ measurement: "granted" });
  assert.equal(consent.isWebTrackingAllowed("measurement"), true);
  assert.equal(consent.isWebTrackingAllowed("ads"), false);
  assert.equal(consent.isWebTrackingAllowed("recording"), true);
});

test("isWebTrackingPending は、同意を待つ区分でまだ回答が無い時だけ true", () => {
  Object.assign(config, { measurement: "consent", ads: "always", recording: "off" });
  assert.deepEqual((["measurement", "ads", "recording"] as const).map(consent.isWebTrackingPending), [true, false, false]);
  consent.setWebTrackingConsent({ measurement: "denied" });
  assert.equal(consent.isWebTrackingPending("measurement"), false);
});

test("setWebTrackingConsent: 書いた区分だけ変わり、何区分変わっても知らせは 1 回、変わらなければ 0 回、解除後は来ない", () => {
  let calls = 0;
  const off = consent.subscribeWebTrackingConsent(() => {
    calls += 1;
  });
  consent.setWebTrackingConsent({ measurement: "granted", ads: "denied" });
  assert.equal(calls, 1);
  assert.equal(consent.getWebTrackingConsent("recording"), "unknown");
  consent.setWebTrackingConsent({ measurement: "granted" });
  consent.setWebTrackingConsent({});
  assert.equal(calls, 1);
  off();
  consent.setWebTrackingConsent({ ads: "granted" });
  assert.equal(calls, 1);
  assert.equal(consent.getWebTrackingConsent("ads"), "granted");
});
