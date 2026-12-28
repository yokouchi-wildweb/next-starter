// src/domains/core/messaging/plugs/messagingChannels/line/index.ts
//
// 上流の送信チャンネル line(LINE push)。既定は切(messaging の config channels.line.enabled、fork は src/config の上書きで開ける)。
// 宛先は auth の公開の読み口 listNotifyRecipients(通知の許可 = 用途 notify が生きている LINE の身元の subject と友だちの状態、D55)。
// 提供元は lib line の項目そのもの(lineConnectionProvider)を渡す。中身: ./createLineChannel.ts

import { connectionStartUrl } from "@/domains/core/auth/services/client/connectionStartUrl";
import { listNotifyRecipients } from "@/domains/core/auth/services/server/connectionReads";
import { getLineFriendAddUrl, lineConnectionProvider, pushMessage, textMessage } from "@/lib/line";

import { messagingConfig } from "@/domains/core/messaging/config";
import { MESSAGE_PREFERENCES_PAGE_PATH } from "@/domains/core/messaging/constants/preferences";
import { createLineChannel } from "./createLineChannel";

export const channel = createLineChannel({
  enabled: messagingConfig.channels.line.enabled,
  // LINE とつなぐ入口(auth の connectionStartUrl。1 つのつながりで LINE の開いた用途を全部頼む D146、notify が開いていれば bot_prompt。戻り先は好みのページ)
  connectHref: connectionStartUrl("line", { redirectAfter: MESSAGE_PREFERENCES_PAGE_PATH }),
  // 友だちでない・ブロックの人の案内先(lib line の friendAddUrl。読み込み時に 1 回読む: 値はリテラル)
  friendAddUrl: getLineFriendAddUrl(),
  async findRecipients(userIds) {
    if (userIds.length === 0 || lineConnectionProvider.isConfigured?.() === false) return [];
    const recipients = await listNotifyRecipients(userIds, lineConnectionProvider);
    return recipients.map((recipient) => ({
      userId: recipient.userId,
      address: recipient.subject,
      friend: typeof recipient.providerState?.friend === "boolean" ? recipient.providerState.friend : null,
    }));
  },
  push: (to, text, options) => pushMessage(to, [textMessage(text)], { retryKey: options.retryKey }),
});
