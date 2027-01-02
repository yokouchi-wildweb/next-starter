// src/domains/core/messaging/plugs/messagingChannels/sms/index.ts
//
// 上流の送信チャンネル sms(大事なお知らせの SMS、D27)。既定は切(messaging の config channels.sms.enabled、fork は src/config の上書きで開ける)。
// 宛先は users の確かめ済みの電話番号(phone_verified_at の在る行)。端末の帳簿 message_endpoints は使わない。
// 業者へ渡す所は点 smsSender(1 行スイッチ ./smsSender.ts)。中身: ./createSmsChannel.ts

import { and, inArray, isNotNull, isNull } from "drizzle-orm";

import { business } from "@/business";
import { gate } from "@/featureGate";
import { db } from "@/lib/drizzle";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import { isAccountItemEditable } from "@/domains/core/user/utils/accountItems";
import { normalizePhoneNumber } from "@/domains/core/user/utils/phoneNumber";

import { messagingConfig } from "@/domains/core/messaging/config";
import { createSmsChannel } from "./createSmsChannel";
import { smsSender } from "./smsSender";

/** 電話番号の画面(マイページ) */
const PHONE_PAGE_PATH = "/mypage/account/phone";

const { enabled, maxLength, validForSeconds, connectTexts } = messagingConfig.channels.sms;

export const channel = createSmsChannel({
  enabled,
  maxLength,
  validForSeconds,
  connectTexts,
  sender: smsSender,
  serviceName: business.serviceNameShort,
  // SMS 認証の機能が閉じていると、この画面は番号を確かめずに登録する(SMS は届くようにならない)ので案内しない
  connectHref: () => (gate.enabled("phoneVerification") && isAccountItemEditable("phone") ? PHONE_PAGE_PATH : undefined),
  async findVerifiedNumbers(userIds) {
    if (userIds.length === 0) return [];
    const rows = await db
      .select({ userId: UserTable.id, phoneNumber: UserTable.phoneNumber })
      .from(UserTable)
      .where(
        and(
          inArray(UserTable.id, [...userIds]),
          isNull(UserTable.deletedAt),
          isNotNull(UserTable.phoneNumber),
          isNotNull(UserTable.phoneVerifiedAt),
        ),
      );
    return rows.flatMap(({ userId, phoneNumber }) => (phoneNumber ? [{ userId, address: normalizePhoneNumber(phoneNumber) }] : []));
  },
});
