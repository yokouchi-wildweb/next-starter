// src/domains/core/messaging/services/server/unsubscribe/store.ts

import { eq } from "drizzle-orm";

import { db } from "@/lib/drizzle";

import { UserTable } from "@/domains/core/user/entities/drizzle";

import { MessagePreferenceTable, MessageSuppressionTable } from "../../../entities/drizzle";
import { MESSAGE_ALL } from "../../../constants/domain";
import { MESSAGE_PREFERENCE_CONFLICT_TARGET } from "../preferences/store";
import { categories, channels } from "../lists";
import { withdrawPromotionConsent } from "../promotionConsent";
import { isPromotionConsentChannel } from "../sendMessage/promotionEmail";
import { UNSUBSCRIBE_SURFACE, type OneClickStore } from "./recordOneClick";

export const drizzleOneClickStore: OneClickStore = {
  isPromotionEmail(category, channel) {
    return isPromotionConsentChannel(channels, categories[category]?.kind ?? null, channel);
  },
  async withdrawPromotion({ userId, source, dispatchId }) {
    const result = await withdrawPromotionConsent({ userId, surface: UNSUBSCRIBE_SURFACE, source, dispatchId });
    return result.recorded;
  },
  async addPreference({ userId, category, channel, source, sourceMessageKey, sourceDispatchId }) {
    const [user] = await db.select({ id: UserTable.id }).from(UserTable).where(eq(UserTable.id, userId)).limit(1);
    if (!user) return false;
    await db
      .insert(MessagePreferenceTable)
      .values({
        user_id: userId,
        category,
        channel,
        source,
        source_message_key: sourceMessageKey,
        source_dispatch_id: sourceDispatchId,
        // ワンクリックはカテゴリー × 送信チャンネルの行(kind '*' = 種別まるごとではない)
        kind: MESSAGE_ALL,
      })
      .onConflictDoNothing({ target: MESSAGE_PREFERENCE_CONFLICT_TARGET });
    return true;
  },
  async addSuppression({ channel, addressHash, scope, source, sourceMessageKey, sourceDispatchId }) {
    await db
      .insert(MessageSuppressionTable)
      .values({
        channel,
        address_hash: addressHash,
        reason: "one_click",
        scope,
        source,
        source_message_key: sourceMessageKey,
        source_dispatch_id: sourceDispatchId,
      })
      .onConflictDoNothing({
        target: [MessageSuppressionTable.channel, MessageSuppressionTable.address_hash, MessageSuppressionTable.scope],
      });
  },
};
