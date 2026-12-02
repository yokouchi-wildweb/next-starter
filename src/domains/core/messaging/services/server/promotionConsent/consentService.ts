// src/domains/core/messaging/services/server/promotionConsent/consentService.ts
//
// 宣伝のメールの同意(D229〜D232)。利用者の好み・お知らせとは別物で、宣伝のメールだけに効く 1 人 1 つの同意。
// - grant: 門 messagingPromotionEmail が閉なら記録しない(閉なら登録の欄も部品も出ないので、届くのは古い画面だけ)。
//   開なら 文言の写し(版 = 描いた文言の sha256)・履歴 1 行(その時の宛先)・状態 granted を 1 つの取引で書く。既に granted なら何も書かない
// - withdraw: 門に関わらず受ける(配信停止は送ったメールから来る)。granted の時だけ履歴 1 行と状態 withdrawn。
//   行なし・withdrawn は何も書かない(同意の無い人には宣伝のメールを送らないので、取り下げる物が無い)
// - 履歴は足すだけ。退会・期限削除は userLifecycle と expiryRules の項目が持つ

import { createHash } from "node:crypto";

import type { MessagePromotionConsentState } from "../../../entities/messagePromotionConsent/model";
import type { MessagePromotionConsentSource } from "../../../entities/messagePromotionConsentEvent/model";
import type { PromotionConsentStore } from "./types";

/** 文言の版 = 描いた文言の sha256(hex) */
export function promotionConsentTextVersion(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

const DAY_MS = 24 * 60 * 60 * 1000;

export type GrantPromotionConsentInput = {
  userId: string;
  /** 取った画面の鍵(登録の画面・部品を置いた画面) */
  surface: string;
  source: MessagePromotionConsentSource;
  /** 利用者に見せた文言(描いたそのもの) */
  text: string;
};

export type WithdrawPromotionConsentInput = {
  userId: string;
  surface: string;
  source: MessagePromotionConsentSource;
  /** 取り下げを結ぶ送信(配信停止のリンク) */
  dispatchId?: string | null;
};

export type PromotionConsentResult =
  | { recorded: true; state: MessagePromotionConsentState; eventId: string }
  | { recorded: false; reason: "closed" | "unchanged" };

export type PromotionConsentServiceDeps<Tx> = {
  /** 大域の store(取引はこの store の transaction) */
  store: PromotionConsentStore;
  /** 呼び手の取引の上の store(呼び手の取引の中で書く時) */
  storeOn: (tx: Tx) => PromotionConsentStore;
  /** 門 messagingPromotionEmail が開か */
  isOpen: () => boolean;
  /** 退会・削除の後に履歴を残す日数(messaging の設定 promotionConsent.retainDaysAfterClose) */
  retainDaysAfterClose: () => number;
  now: () => Date;
};

export function createPromotionConsentService<Tx>(deps: PromotionConsentServiceDeps<Tx>) {
  /** tx があればその中(savepoint)、無ければ store の取引 */
  function inTransaction<T>(tx: Tx | undefined, work: (store: PromotionConsentStore) => Promise<T>): Promise<T> {
    return (tx === undefined ? deps.store : deps.storeOn(tx)).transaction(work);
  }

  async function grant(input: GrantPromotionConsentInput, tx?: Tx): Promise<PromotionConsentResult> {
    if (!deps.isOpen()) return { recorded: false, reason: "closed" };
    return inTransaction(tx, async (store) => {
      if ((await store.findState(input.userId)) === "granted") return { recorded: false, reason: "unchanged" };
      const at = deps.now();
      const textVersion = promotionConsentTextVersion(input.text);
      await store.insertText(textVersion, input.text);
      const eventId = await store.insertEvent({
        userId: input.userId,
        action: "grant",
        occurredAt: at,
        surface: input.surface,
        source: input.source,
        textVersion,
        address: await store.findAddress(input.userId),
        sourceDispatchId: null,
      });
      await store.upsertState(input.userId, "granted", eventId, at);
      return { recorded: true, state: "granted", eventId };
    });
  }

  async function withdraw(input: WithdrawPromotionConsentInput, tx?: Tx): Promise<PromotionConsentResult> {
    return inTransaction(tx, async (store) => {
      if ((await store.findState(input.userId)) !== "granted") return { recorded: false, reason: "unchanged" };
      const at = deps.now();
      const eventId = await store.insertEvent({
        userId: input.userId,
        action: "withdraw",
        occurredAt: at,
        surface: input.surface,
        source: input.source,
        textVersion: null,
        address: await store.findAddress(input.userId),
        sourceDispatchId: input.dispatchId ?? null,
      });
      await store.upsertState(input.userId, "withdrawn", eventId, at);
      return { recorded: true, state: "withdrawn", eventId };
    });
  }

  /**
   * 退会・削除(節目 cleanup・hardDeleting): 状態の行を消し(同意なしに戻る)、履歴に残す日 = 今 + 保存の日数を付ける
   * (既に付いた行は変えない = 最初の退会の日から数える)。門は見ない(閉でも記録を残し続けない)
   */
  async function closeAccount(userId: string, tx?: Tx): Promise<void> {
    await inTransaction(tx, async (store) => {
      await store.deleteState(userId);
      const until = new Date(deps.now().getTime() + deps.retainDaysAfterClose() * DAY_MS);
      await store.markRetain(userId, until);
    });
  }

  /** 再登録(退会 → 有効): 履歴の残す日を外す。同意は戻さない(状態の行なし = 同意なし) */
  async function reopenAccount(userId: string, tx?: Tx): Promise<void> {
    await (tx === undefined ? deps.store : deps.storeOn(tx)).clearRetain(userId);
  }

  return {
    grant,
    withdraw,
    closeAccount,
    reopenAccount,
    /** 今の状態(granted / withdrawn / null = まだ無い) */
    stateOf: (userId: string, tx?: Tx) => (tx === undefined ? deps.store : deps.storeOn(tx)).findState(userId),
    /** 渡した利用者のうち granted の人(送る時の判定が束で使う) */
    grantedUserIds: async (userIds: readonly string[], tx?: Tx): Promise<Set<string>> =>
      new Set(await (tx === undefined ? deps.store : deps.storeOn(tx)).findGranted(userIds)),
  };
}

export type PromotionConsentService<Tx> = ReturnType<typeof createPromotionConsentService<Tx>>;
