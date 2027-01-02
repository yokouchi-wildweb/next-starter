// src/domains/core/messaging/services/server/sendMessage/stops.ts
//
// 配信停止(D35): 好み(message_preferences)と宛先の停止(message_suppressions)で配達の計画を外す。
// 小さな送信の展開・cron の展開・cron が送る直前に呼ぶ。
// - 好み: 種別の性質 userStoppable(activity・promotion)で required でない連絡だけ。利用者 × カテゴリー × 送信チャンネル、'*' は全部に当たる。
//   種別まるごとの行(kind = 連絡の種別、'*' '*')・カテゴリーが入っているグループの行('group:<鍵>'、D123)も当たる。
//   当たる行が 1 つでもあれば止める(和、許可の行は無い。D71)
// - 宛先の停止(正規化した宛先の sha256): 種別の性質 addressStop が all の連絡は hard_bounce・complaint・manual にいつも従い、
//   one_click は範囲(scope)が連絡のカテゴリーか '*' の時だけ従う。hardBounce の種別(functional・security)と required は hard_bounce だけ
// 種別の値で分けない(lib/messaging の MESSAGE_KIND_TRAITS を引く)
// - 宛先が複数なら止めた宛先だけを外す。残りが無ければ suppressed + reason suppression。好みで外した行は reason preference
// - 宣伝 × 宣伝を送れない送信チャンネル(性質 refusesPromotion。上流は sms)の計画は、何より先に止める(reason promotion_refused)。
//   カテゴリーの一覧からは外してあるので、ここに来るのは外す前に書かれた予約・配達の行だけ
// - 宣伝のメール(D229): 種別の性質 consentRequired の連絡 × 送信チャンネルの性質 promotionConsent の計画は、好み・宛先の停止より先に
//   独立に確かめる(required でも越えない、honoursPreferences と混ぜない)。門 messagingPromotionEmail が閉 → reason promotion_closed、
//   開 → 同意(granted)でない利用者と利用者の無い宛先 → reason promotion_consent。展開・送る直前・見込みが同じ判定を通るので、
//   閉の間に時刻を迎えた予約のメールの配達は promotion_closed で終わり、開け直しても送らない

import { createHash } from "node:crypto";

import { isPromotionRefused, kindTraits, type MessageKind } from "@/lib/messaging";

import { MESSAGE_ALL } from "../../../constants/domain";
import { groupRowOfCategory } from "../preferences/groupRows";
import { isPromotionConsentChannel } from "./promotionEmail";
import type { MessageSendDeps } from "./types";

/** 停止の確かめに要る連絡の性質 */
export type StopContext = { kind: MessageKind | null; required: boolean; category: string | null };

/** 停止を確かめる計画(展開の計画と、cron が取った配達の行の両方) */
export type StopTarget = {
  recipientKey: string;
  userId: string | null;
  channel: string;
  addresses: string[];
};

export type StopVerdict =
  | { stopped: false; addresses: string[] }
  | { stopped: true; reason: StopReason };

/** 止めた理由(message_deliveries.reason の一部) */
export type StopReason = "preference" | "suppression" | "promotion_refused" | "promotion_closed" | "promotion_consent";

/** 宛先の正規化(前後の空白を外して小文字)の sha256。addr:<hash> の受信者の鍵と宛先の停止の address_hash に使う */
export function hashAddress(address: string): string {
  return createHash("sha256").update(address.trim().toLowerCase()).digest("hex");
}

/** 好みに従う連絡か(= 受信者が止められる連絡。メールは List-Unsubscribe を付ける) */
export function honoursPreferences(context: StopContext): boolean {
  return Boolean(kindTraits(context.kind)?.userStoppable) && !context.required && Boolean(context.category);
}

/** その連絡が従う宛先の停止か */
function suppressionApplies(context: StopContext, row: { reason: string; scope: string }): boolean {
  if (context.required || kindTraits(context.kind)?.addressStop === "hardBounce") return row.reason === "hard_bounce";
  if (row.reason === "one_click") return row.scope === MESSAGE_ALL || row.scope === context.category;
  return true;
}

/**
 * 計画ごとの停止の判定(並びは targets と同じ)。
 */
export async function checkStops(
  deps: MessageSendDeps,
  context: StopContext,
  targets: readonly StopTarget[],
): Promise<StopVerdict[]> {
  if (targets.length === 0) return [];

  // 宣伝のメール(独立の確かめ。止めた計画は好み・宛先の停止を読まない)
  const promotionStops = new Map<StopTarget, StopVerdict>();
  for (const target of targets) {
    if (isPromotionRefused(deps.channels, context.kind, target.channel)) promotionStops.set(target, { stopped: true, reason: "promotion_refused" });
  }
  const promotionTargets = targets.filter(
    (target) => !promotionStops.has(target) && isPromotionConsentChannel(deps.channels, context.kind, target.channel),
  );
  if (promotionTargets.length > 0) {
    if (!deps.promotionEmail.open()) {
      for (const target of promotionTargets) promotionStops.set(target, { stopped: true, reason: "promotion_closed" });
    } else {
      const userIds = [...new Set(promotionTargets.flatMap((target) => (target.userId ? [target.userId] : [])))];
      const granted = userIds.length > 0 ? await deps.promotionEmail.grantedUserIds(userIds) : new Set<string>();
      for (const target of promotionTargets) {
        if (!target.userId || !granted.has(target.userId)) promotionStops.set(target, { stopped: true, reason: "promotion_consent" });
      }
    }
  }
  const rest = promotionStops.size === 0 ? targets : targets.filter((target) => !promotionStops.has(target));
  const restVerdicts = await checkOtherStops(deps, context, rest);
  const byTarget = new Map(rest.map((target, index) => [target, restVerdicts[index]]));
  return targets.map((target) => promotionStops.get(target) ?? byTarget.get(target)!);
}

/** 好みと宛先の停止(並びは targets と同じ) */
async function checkOtherStops(
  deps: MessageSendDeps,
  context: StopContext,
  targets: readonly StopTarget[],
): Promise<StopVerdict[]> {
  if (targets.length === 0) return [];
  const channels = [...new Set(targets.map((target) => target.channel))];

  // 好み
  const optedOut = new Set<string>();
  if (honoursPreferences(context)) {
    const userIds = [...new Set(targets.flatMap((target) => (target.userId ? [target.userId] : [])))];
    // カテゴリーが入っているグループの行も当たる(カテゴリーの受け口の group を送る時に読む = 後から入ったカテゴリーも止まる、D123)
    const groupRow = groupRowOfCategory(deps.categories, context.category!);
    for (const row of await deps.store.findOptOuts(userIds, context.category!, context.kind, channels, groupRow)) {
      optedOut.add(`${row.userId}|${row.channel}`);
    }
  }

  // 宛先の停止(送信チャンネルごとに 1 回引く)
  const suppressed = new Set<string>();
  for (const channel of channels) {
    const hashes = [
      ...new Set(targets.filter((t) => t.channel === channel).flatMap((t) => t.addresses.map(hashAddress))),
    ];
    if (hashes.length === 0) continue;
    for (const row of await deps.store.findSuppressions(channel, hashes)) {
      if (suppressionApplies(context, row)) suppressed.add(`${channel}|${row.addressHash}`);
    }
  }

  return targets.map((target): StopVerdict => {
    if (
      target.userId &&
      (optedOut.has(`${target.userId}|${target.channel}`) || optedOut.has(`${target.userId}|${MESSAGE_ALL}`))
    ) {
      return { stopped: true, reason: "preference" };
    }
    const kept = target.addresses.filter((address) => !suppressed.has(`${target.channel}|${hashAddress(address)}`));
    if (target.addresses.length > 0 && kept.length === 0) return { stopped: true, reason: "suppression" };
    return { stopped: false, addresses: kept };
  });
}
