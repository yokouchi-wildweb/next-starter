// src/domains/core/messaging/services/server/promotionConsent/types.ts
//
// 宣伝のメールの同意の service が見る store の形(テストは偽物を渡す)

import type { MessagePromotionConsentState } from "../../../entities/messagePromotionConsent/model";
import type {
  MessagePromotionConsentAction,
  MessagePromotionConsentSource,
} from "../../../entities/messagePromotionConsentEvent/model";

/** 履歴に足す 1 行(id・created_at は store が決める) */
export type PromotionConsentEventAdd = {
  userId: string;
  action: MessagePromotionConsentAction;
  occurredAt: Date;
  surface: string;
  source: MessagePromotionConsentSource;
  textVersion: string | null;
  address: string | null;
  sourceDispatchId: string | null;
};

export interface PromotionConsentStore {
  /** 今の状態。行なし = null(まだ無い) */
  findState(userId: string): Promise<MessagePromotionConsentState | null>;
  /** 渡した利用者のうち granted の人の id(1 回の select) */
  findGranted(userIds: readonly string[]): Promise<string[]>;
  /** その時の宛先(users.email)。利用者がいなければ null */
  findAddress(userId: string): Promise<string | null>;
  /** 文言の写し(同じ版は何もしない) */
  insertText(textVersion: string, text: string): Promise<void>;
  /** 履歴に 1 行足し、その id を返す(中身の書き換え・削除の口は持たない。変えるのは残す日 retain_until だけ) */
  insertEvent(event: PromotionConsentEventAdd): Promise<string>;
  /** 状態を 1 人 1 行で書く(無ければ作り、あれば置き換える) */
  upsertState(userId: string, state: MessagePromotionConsentState, eventId: string, at: Date): Promise<void>;
  /** 状態の行を消す(退会・削除。無ければ何もしない) */
  deleteState(userId: string): Promise<void>;
  /** 本人の履歴のうち残す日の無い行に残す日を付ける(既に付いた行は変えない) */
  markRetain(userId: string, until: Date): Promise<void>;
  /** 本人の履歴の残す日を外す(再登録) */
  clearRetain(userId: string): Promise<void>;
  /** 中の書き込みを 1 つの取引にまとめる(取引の上の store なら savepoint) */
  transaction<T>(work: (store: PromotionConsentStore) => Promise<T>): Promise<T>;
}
