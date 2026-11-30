// src/lib/line/plugs/loginMethods/line.ts
// 増設点 loginMethods(lib authBackend)の LINE ログインの項目(名前 line → /api/auth/methods/line/start・callback)。
// チャネルの値は lib の設定(src/config/lib/line.config.ts の loginChannelId / loginChannelSecret)。揃わなければ項目は出ない

import type { LoginMethodItem } from "@/lib/authBackend/points";

import { lineConfig } from "../../config";
import { createLineLoginMethod } from "../../loginMethod";

export const method: LoginMethodItem = createLineLoginMethod({
  channel: { channelId: () => lineConfig.loginChannelId(), channelSecret: () => lineConfig.loginChannelSecret() },
});
