// src/lib/line/plugs/connectionProviders/line.ts
// 増設点 connectionProviders(lib authBackend)の LINE の項目(名前 line)。用途 login・notify。
// チャネルの値と提供者の ID は lib の設定(src/config/lib/line.config.ts の loginChannelId / loginChannelSecret / providerId)。揃わなければ項目は出ない

import type { ConnectionProviderItem } from "@/lib/authBackend/points";

import { lineConfig } from "../../config";
import { createLineConnectionProvider } from "../../connectionProvider";

export const provider: ConnectionProviderItem = createLineConnectionProvider({
  channel: {
    channelId: () => lineConfig.loginChannelId(),
    channelSecret: () => lineConfig.loginChannelSecret(),
    providerId: () => lineConfig.providerId(),
  },
});
