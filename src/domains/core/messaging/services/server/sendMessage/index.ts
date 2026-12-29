// src/domains/core/messaging/services/server/sendMessage/index.ts
//
// 新しい送る口(sendMessage / sendMessageToMany)。本物の部品(DB・受け口の一覧・生成の一覧・config)を結ぶ。
// 呼び手は messagingService.sendMessage / sendMessageToMany を使う。

import { after } from "next/server";

import { business } from "@/business";
import { gate } from "@/featureGate";
import { getAuditContext } from "@/lib/audit/server";
import { queueEntryKick } from "@/lib/drizzle";
import { getAppBaseUrl } from "@/lib/url";
import { messageRegistry } from "@/registry/messageRegistry";
import { userGroupEvaluator } from "@/domains/core/userGroup/services/server";

import { messageDomainOpen } from "../domainGate";
import { drizzleMessageOverrideStore } from "../overrides/store";
import { drizzleMessageTemplateSource } from "../templates/source";
import { buildUnsubscribeUrl, isUnsubscribeConfigured } from "../unsubscribe/token";

import { messagingConfig } from "../../../config";
import { categories, channels, enrichers, layoutEmails, layouts, subscribers } from "../lists";
import { subscribedEventTypes } from "../events/internalEvents";
import { promotionConsentGrantedUserIds } from "../promotionConsent";
import { createMessageSender } from "./sender";
import { createDrizzleMessageSendStore, drizzleMessageSendStore } from "./store";
import { drizzleMessageThrottleStore } from "./throttleStore";
import type { MessageSendDeps, SendMessageInput, SendMessageResult, SendMessageToManyInput } from "./types";

/** 送る口の本物の部品(掃き出しの cron も同じ部品を使う) */
export const sendMessageDeps: MessageSendDeps = {
  store: drizzleMessageSendStore,
  storeFor: (tx) => createDrizzleMessageSendStore(tx),
  // 連絡のドメインが門で閉じていれば送らない(D77)
  domainOpen: messageDomainOpen,
  channels,
  enrichers,
  // レイアウト(D122)と、送信チャンネルごとのレイアウトの描き方の表(email = layoutEmails。inApp の描き方は client の一覧なので S6 まで渡さない)
  layouts,
  layoutRenderers: { email: layoutEmails },
  // グループ宛て(門 userGroups が閉なら拒む。評価の口も閉なら 404)
  groups: {
    enabled: () => gate.enabled("userGroups"),
    sendTarget: (groupId) => userGroupEvaluator.sendTarget(groupId),
    memberWhere: (groupId, options) => userGroupEvaluator.memberWhere(groupId, options),
  },
  registry: messageRegistry,
  config: messagingConfig,
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  context: () => ({ serviceName: business.serviceName, serviceNameShort: business.serviceNameShort, appBaseUrl: getAppBaseUrl() }),
  actor: () => {
    const ctx = getAuditContext();
    return { actorId: ctx?.actorId ?? null, actorType: ctx?.actorType ?? null };
  },
  unsubscribe: { configured: isUnsubscribeConfigured, url: buildUnsubscribeUrl },
  // 宣伝のメールの門と同意(D229。閉なら止め、開なら同意の人だけ)
  promotionEmail: {
    open: () => gate.enabled("messagingPromotionEmail"),
    grantedUserIds: (userIds) => promotionConsentGrantedUserIds(userIds),
  },
  // 保存されたテンプレート(DB のテンプレートで送る時の版の固定)
  templates: drizzleMessageTemplateSource,
  // カテゴリー(fork の override を重ねた後): 定義の category を照らし、種別と送信チャンネルを引く
  categories,
  // 会話の間引き(throttle のある連絡だけ、鍵ごとの advisory lock)
  throttle: drizzleMessageThrottleStore,
  // 内部の事件は登録した購読が聞いている種類だけ書く
  eventTypes: subscribedEventTypes(Object.values(subscribers)),
  // 管理画面のテキストの編集(門 messagingOverrides が開の時だけ、定義ごとに 1 回読む。欄の道 = レイアウトの欄の鍵、版つき)
  adminOverrides: {
    enabled: () => gate.enabled("messagingOverrides"),
    async load(messageKey) {
      const rows = await drizzleMessageOverrideStore.listByMessage(messageKey);
      return rows.map((row) => ({ fieldPath: row.fieldPath, value: row.value, layoutVersion: row.layoutVersion }));
    },
  },
};

const sender = createMessageSender(sendMessageDeps);

/** 1 つの送信を 1 束進める(掃き出しの continueSending。sweep は送る口を読むので遅れて読む)。投げない: 既に閉じた・戻った送信は掃き出しに任せる */
async function continueDispatch(dispatchId: string): Promise<void> {
  try {
    const { continueSending } = await import("../sweep");
    await continueSending(dispatchId);
  } catch (error) {
    console.warn(JSON.stringify({ level: "warn", domain: "messaging", event: "send kick skipped", dispatchId, error: error instanceof Error ? error.name : "unknown" }));
  }
}

/**
 * 入口の合図(D252): tx の道で書いた送信(processing)は、入口の本体の後に 1 束進める。要求の中は after(応答を待たせない)、
 * 要求の外(task の走らせ手)はその場で。入口の外・届かない時は掃き出しの cron が届ける(取引が戻っていれば送信の行が無く何もしない)
 */
function kickAfterEntry(input: { tx?: unknown }, result: SendMessageResult): SendMessageResult {
  const { dispatchId } = result;
  if (input.tx && dispatchId && result.status === "processing") {
    queueEntryKick({
      label: `messaging send ${dispatchId}`,
      run: async () => {
        try {
          after(() => continueDispatch(dispatchId));
        } catch {
          await continueDispatch(dispatchId);
        }
      },
    });
  }
  return result;
}

export const sendMessage: typeof sender.sendMessage = async (definition, input: SendMessageInput) =>
  kickAfterEntry(input, await sender.sendMessage(definition, input));
export const sendMessageToMany: typeof sender.sendMessageToMany = async (definition, input: SendMessageToManyInput) =>
  kickAfterEntry(input, await sender.sendMessageToMany(definition, input));
export const sendFreeMessage = sender.sendFreeMessage;
export const previewMessage = sender.previewMessage;
export const estimateRecipients = sender.estimateRecipients;
export const sendResolved = sender.sendResolved;
/** 予約の直し(admin/scheduledEdit.ts)が使う: 送る口と同じ時刻の検査と中身の列の組み立て */
export const checkSchedule = sender.checkSchedule;
export const scheduledContent = sender.scheduledContent;
export { resolvedOfDispatch, type DispatchResolveError } from "./dispatchResolved";
export { adminSendableKinds, isAdminSendableKind, TEMPLATE_MESSAGE_KEY } from "./templateDefinition";

export { createMessageSender, type MessagePreview, type MessageSender, type RecipientEstimate } from "./sender";
export { MessageIdempotencyConflict } from "./errors";
export { drizzleMessageSendStore } from "./store";
export {
  addressRecipientKey,
  expandBroadcastChunk,
  resolveTargetChunk,
  userRecipientKey,
  type PlannedDelivery,
} from "./expand";
export type { AnyMessageDefinition } from "./definition";
export type * from "./types";
