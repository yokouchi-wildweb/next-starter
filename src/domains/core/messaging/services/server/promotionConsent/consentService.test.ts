// 宣伝のメールの同意の service の検査(DB は偽物)
// - grant: 門が閉なら記録しない / 開なら写し・履歴(その時の宛先)・状態 granted / 既に granted なら何も書かない
// - withdraw: 門に関わらず受ける / granted の時だけ履歴と状態 withdrawn / 行なし・withdrawn は何も書かない
// - 文言の版は同じ文言で同じ値、違う文言で違う値 / 呼び手の取引を渡せばその上の store で書く
// 実行: pnpm test src/domains/core/messaging/services/server/promotionConsent
import { test } from "node:test";
import assert from "node:assert/strict";

import type { MessagePromotionConsentState } from "../../../entities/messagePromotionConsent/model";
import { createPromotionConsentService, promotionConsentTextVersion } from "./consentService";
import type { PromotionConsentEventAdd, PromotionConsentStore } from "./types";

const USER = "11111111-1111-4111-8111-111111111111";
const AT = new Date("2026-12-01T00:00:00Z");

function fakeStore(initial: Record<string, MessagePromotionConsentState> = {}) {
  const states = new Map(Object.entries(initial));
  const events: PromotionConsentEventAdd[] = [];
  /** 履歴の残す日(本人の行をまとめて 1 つで持つ偽物) */
  const retain = new Map<string, Date | null>();
  const texts = new Map<string, string>();
  let transactions = 0;
  const store: PromotionConsentStore = {
    findState: async (userId) => states.get(userId) ?? null,
    findGranted: async (userIds) => userIds.filter((id) => states.get(id) === "granted"),
    findAddress: async (userId) => (userId === USER ? "taro@example.com" : null),
    insertText: async (version, text) => {
      if (!texts.has(version)) texts.set(version, text);
    },
    insertEvent: async (event) => {
      events.push(event);
      return `event-${events.length}`;
    },
    upsertState: async (userId, state) => {
      states.set(userId, state);
    },
    deleteState: async (userId) => {
      states.delete(userId);
    },
    markRetain: async (userId, until) => {
      if (!retain.get(userId)) retain.set(userId, until);
    },
    clearRetain: async (userId) => {
      retain.set(userId, null);
    },
    transaction: async (work) => {
      transactions++;
      return work(store);
    },
  };
  return { store, states, events, texts, retain, transactions: () => transactions };
}

function service(store: PromotionConsentStore, open = true, onTx?: (tx: string) => PromotionConsentStore) {
  return createPromotionConsentService<string>({
    store,
    storeOn: onTx ?? (() => store),
    isOpen: () => open,
    retainDaysAfterClose: () => 1095,
    now: () => AT,
  });
}

const GRANT = { userId: USER, surface: "signup", source: "signup" as const, text: "キャンペーン情報を受け取る" };
const WITHDRAW = { userId: USER, surface: "unsubscribe", source: "one_click" as const, dispatchId: "d-1" };

test("grant: 門が閉なら何も書かない", async () => {
  const fake = fakeStore();
  assert.deepEqual(await service(fake.store, false).grant(GRANT), { recorded: false, reason: "closed" });
  assert.equal(fake.events.length, 0);
  assert.equal(fake.texts.size, 0);
  assert.equal(fake.states.size, 0);
});

test("grant: 開なら写し・履歴(宛先・版)・状態 granted を 1 つの取引で書く", async () => {
  const fake = fakeStore();
  const result = await service(fake.store).grant(GRANT);
  assert.deepEqual(result, { recorded: true, state: "granted", eventId: "event-1" });
  const version = promotionConsentTextVersion(GRANT.text);
  assert.equal(fake.texts.get(version), GRANT.text);
  assert.deepEqual(fake.events, [
    {
      userId: USER,
      action: "grant",
      occurredAt: AT,
      surface: "signup",
      source: "signup",
      textVersion: version,
      address: "taro@example.com",
      sourceDispatchId: null,
    },
  ]);
  assert.equal(fake.states.get(USER), "granted");
  assert.equal(fake.transactions(), 1);
});

test("grant: 既に granted なら何も書かない / withdrawn からは書く", async () => {
  const granted = fakeStore({ [USER]: "granted" });
  assert.deepEqual(await service(granted.store).grant(GRANT), { recorded: false, reason: "unchanged" });
  assert.equal(granted.events.length, 0);

  const withdrawn = fakeStore({ [USER]: "withdrawn" });
  assert.equal((await service(withdrawn.store).grant(GRANT)).recorded, true);
  assert.equal(withdrawn.states.get(USER), "granted");
});

test("withdraw: 門が閉でも granted なら履歴(版 null・送信)と状態 withdrawn", async () => {
  const fake = fakeStore({ [USER]: "granted" });
  const result = await service(fake.store, false).withdraw(WITHDRAW);
  assert.deepEqual(result, { recorded: true, state: "withdrawn", eventId: "event-1" });
  assert.equal(fake.events[0].action, "withdraw");
  assert.equal(fake.events[0].textVersion, null);
  assert.equal(fake.events[0].sourceDispatchId, "d-1");
  assert.equal(fake.events[0].address, "taro@example.com");
  assert.equal(fake.states.get(USER), "withdrawn");
});

test("withdraw: 行なし・withdrawn は何も書かない", async () => {
  for (const initial of [{}, { [USER]: "withdrawn" as const }]) {
    const fake = fakeStore(initial);
    assert.deepEqual(await service(fake.store).withdraw(WITHDRAW), { recorded: false, reason: "unchanged" });
    assert.equal(fake.events.length, 0);
  }
});

test("文言の版: 同じ文言は同じ値、違う文言は違う値(sha256 の hex)", () => {
  const a = promotionConsentTextVersion("キャンペーン情報を受け取る");
  assert.equal(a, promotionConsentTextVersion("キャンペーン情報を受け取る"));
  assert.notEqual(a, promotionConsentTextVersion("お得な情報を受け取る"));
  assert.match(a, /^[0-9a-f]{64}$/);
});

test("呼び手の取引を渡せばその上の store で書き、状態を引く", async () => {
  const outer = fakeStore();
  const inner = fakeStore({ [USER]: "granted" });
  const seen: string[] = [];
  const svc = service(outer.store, true, (tx) => {
    seen.push(tx);
    return inner.store;
  });
  assert.equal(await svc.stateOf(USER, "tx-1"), "granted");
  assert.deepEqual([...(await svc.grantedUserIds([USER, "other"], "tx-1"))], [USER]);
  await svc.withdraw(WITHDRAW, "tx-1");
  assert.deepEqual(seen, ["tx-1", "tx-1", "tx-1"]);
  assert.equal(inner.events.length, 1);
  assert.equal(outer.events.length, 0);
  assert.equal(await svc.stateOf(USER), null);
});

test("closeAccount: 状態の行を消し、履歴に残す日(今 + 保存の日数)。2 回目は日を変えない。門が閉でも同じ", async () => {
  const fake = fakeStore({ [USER]: "granted" });
  await service(fake.store, false).closeAccount(USER);
  assert.equal(fake.states.has(USER), false);
  assert.deepEqual(fake.retain.get(USER), new Date("2029-11-30T00:00:00Z"));
  const later = createPromotionConsentService<string>({
    store: fake.store,
    storeOn: () => fake.store,
    isOpen: () => true,
    retainDaysAfterClose: () => 1095,
    now: () => new Date("2027-01-01T00:00:00Z"),
  });
  await later.closeAccount(USER);
  assert.deepEqual(fake.retain.get(USER), new Date("2029-11-30T00:00:00Z"), "最初の退会の日から数える");
});

test("reopenAccount: 残す日を外し、同意は戻さない", async () => {
  const fake = fakeStore({ [USER]: "granted" });
  const s = service(fake.store);
  await s.closeAccount(USER);
  await s.reopenAccount(USER);
  assert.equal(fake.retain.get(USER), null);
  assert.equal(await s.stateOf(USER), null);
});
