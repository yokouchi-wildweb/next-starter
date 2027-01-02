// src/lib/messaging/receptacles/promotionChannels.ts
//
// 宣伝を送れない送信チャンネル(性質 refusesPromotion。上流は sms)を、宣伝のカテゴリー(種別の性質 promotional)の送信チャンネルから外す純関数。
// 外すのはカテゴリーの一覧を作る所の 1 度だけで、送る口・管理の画面・好みの表は外した後の一覧を読む。
// 誤りで止めずに外す: 止めると、その送信チャンネルと関係の無い宣伝(メールなど)まで出なくなる。書いた人には出荷の検査が文で知らせる

import { kindTraits } from "../definition/kinds";
import type { MessageCategory, MessageChannel } from "./types";

type Channels = Readonly<Record<string, Pick<MessageChannel, "refusesPromotion">>>;

/** その種別の連絡を、その送信チャンネルで送ってはいけないか */
export function isPromotionRefused(channels: Channels, kind: string | null | undefined, channel: string): boolean {
  return Boolean(kindTraits(kind)?.promotional) && Boolean(channels[channel]?.refusesPromotion);
}

const refusedOf = (category: MessageCategory, channels: Channels) =>
  category.channels.filter((channel) => isPromotionRefused(channels, category.kind, channel));

/** 宣伝のカテゴリーから、宣伝を送れない送信チャンネルを外した一覧(外す物の無いカテゴリーは元の物のまま) */
export function withoutPromotionRefusals(
  categories: Readonly<Record<string, MessageCategory>>,
  channels: Channels,
): Readonly<Record<string, MessageCategory>> {
  const kept = Object.entries(categories).map(([key, category]) => {
    const refused = refusedOf(category, channels);
    if (refused.length === 0) return [key, category] as const;
    const { defaultChannels, ...rest } = category;
    const defaults = defaultChannels?.filter((channel) => !refused.includes(channel)) ?? [];
    return [
      key,
      {
        ...rest,
        channels: category.channels.filter((channel) => !refused.includes(channel)),
        // 初めに入る物が全部外れたら、無い時と同じ(残った送信チャンネルの全部)
        ...(defaults.length > 0 ? { defaultChannels: defaults } : {}),
      },
    ] as const;
  });
  return Object.assign(Object.create(null), Object.fromEntries(kept));
}

/** 外す物の在るカテゴリーごとに 1 つの文(空 = 誤り無し)。出荷の検査と、読み込みの時のログが使う */
export function promotionRefusalProblems(categories: Readonly<Record<string, MessageCategory>>, channels: Channels): string[] {
  return Object.entries(categories).flatMap(([key, category]) => {
    const refused = refusedOf(category, channels);
    return refused.length === 0
      ? []
      : [`カテゴリー ${key}: 種別 ${category.kind}(宣伝)は送信チャンネル ${refused.join(", ")} で送れない。channels から ${refused.join(", ")} を外す(大事なお知らせなら、宣伝でない種別のカテゴリーに入れる)`];
  });
}
