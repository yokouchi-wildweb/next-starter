// src/domains/core/auth/services/server/signup/consentSlots.test.ts
// 同意の差し込みの 1 つの判断(偽物の一覧と門番、DB 不要): 今記録しない項目(isActive false)は欄にも送信の並びにも出ない、省略はいつも、label の無い項目は欄を出さない
// 実行: pnpm test src/domains/core/auth/services/server/signup/consentSlots.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const state = { active: true, closedDomains: [] as string[] };
const handle = async () => {};
const items = [
  { domain: "messaging", name: "marketingConsent", requires: [], plug: { name: "marketingConsent", label: "宣伝のメールを受け取る", isActive: () => state.active, handle } },
  { domain: "sample", name: "always", requires: [], plug: { name: "always", label: "いつもの欄", handle } },
  { domain: "sample", name: "noLabel", requires: [], plug: { name: "noLabel", handle } },
];

mock.module("@/featureGate", {
  namedExports: {
    gate: { plugs: <T extends { domain: string | null }>(list: readonly T[]) => list.filter((item) => !state.closedDomains.includes(item.domain ?? "")) },
  },
});
mock.module("../../../extensions/signupConsents", { namedExports: { signupConsents: items } });

let mod: typeof import("./consentSlots");
before(async () => {
  mod = await import("./consentSlots");
});
beforeEach(() => {
  state.active = true;
  state.closedDomains = [];
});

test("記録する間は欄に出て、送信の並びにも入る", () => {
  assert.deepEqual(mod.signupConsentSlots(), [
    { name: "marketingConsent", label: "宣伝のメールを受け取る" },
    { name: "always", label: "いつもの欄" },
  ]);
  assert.deepEqual(mod.activeSignupConsents().map((item) => item.name), ["marketingConsent", "always", "noLabel"]);
});

test("isActive が false の項目は欄にも送信の並びにも出ない(門 messagingPromotionEmail が閉)", () => {
  state.active = false;
  assert.deepEqual(mod.signupConsentSlots(), [{ name: "always", label: "いつもの欄" }]);
  assert.deepEqual(mod.activeSignupConsents().map((item) => item.name), ["always", "noLabel"]);
});

test("閉じたドメインの項目は外す", () => {
  state.closedDomains = ["messaging"];
  assert.deepEqual(mod.activeSignupConsents().map((item) => item.name), ["always", "noLabel"]);
});
