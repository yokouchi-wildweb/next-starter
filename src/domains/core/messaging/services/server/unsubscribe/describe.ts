// src/domains/core/messaging/services/server/unsubscribe/describe.ts
//
// 確認のページ(/unsubscribe)が見せる中身: トークンを確かめ、止めるカテゴリーと送信チャンネルの表示名を返す(書き込みは無い)。
// 止める処理は API の POST(/api/messaging/unsubscribe)だけ

import type { MessageCategory, MessageChannel } from "@/lib/messaging";

import { categories, channels } from "../lists";

import { isPromotionConsentChannel } from "../sendMessage/promotionEmail";
import { verifyUnsubscribeToken } from "./token";

export type UnsubscribeTokenDescription =
  | { valid: false }
  | {
      valid: true;
      /** 止めるカテゴリーの表示名(受け口に無い鍵なら鍵のまま) */
      categoryLabel: string;
      /** 止める送信チャンネルの表示名(受け口に無い鍵なら鍵のまま) */
      channelLabel: string;
      /** 宣伝のメール(利用者宛て)の停止 = 宣伝のメールの同意の取り下げ(宣伝のメールが全部止まる、D229) */
      promotionEmail: boolean;
    };

type Lists = {
  categories: Readonly<Record<string, Pick<MessageCategory, "label" | "kind">>>;
  channels: Readonly<Record<string, MessageChannel>>;
};

/** 純関数(受け口の一覧を渡す)。テストと describeUnsubscribeToken が使う */
export function describeUnsubscribeTokenWith(lists: Lists, token: string | null | undefined): UnsubscribeTokenDescription {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return { valid: false };
  return {
    valid: true,
    categoryLabel: lists.categories[payload.category]?.label ?? payload.category,
    channelLabel: lists.channels[payload.channel]?.label ?? payload.channel,
    promotionEmail:
      payload.recipientKey.startsWith("user:") &&
      isPromotionConsentChannel(lists.channels, lists.categories[payload.category]?.kind ?? null, payload.channel),
  };
}

/** トークンを確かめて止める物の表示名を返す */
export function describeUnsubscribeToken(token: string | null | undefined): UnsubscribeTokenDescription {
  return describeUnsubscribeTokenWith({ categories, channels }, token);
}
