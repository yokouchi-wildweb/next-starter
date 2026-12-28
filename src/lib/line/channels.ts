// src/lib/line/channels.ts
//
// LINE のチャネルの値を設定(./config.ts の lineConfig、上書きは src/config/lib/line.config.ts)から読む。lib の中では env を読まない。
// - 空・undefined = 未設定。ログインのチャネルと Messaging API のチャネルは要る時に読む: 未設定なら投げる
// - Messaging の秘密(webhook の署名)・LIFF ID・友だち追加の URL は未設定なら undefined(投げない)

import { lineConfig, type LineConfig } from "./config";

type ChannelKey = "loginChannelId" | "loginChannelSecret" | "messagingChannelAccessToken" | "messagingChannelSecret";

/** 呼んだ時に読む関数の鍵(friendAddUrl はそのままの値) */
type FunctionKey = Exclude<keyof LineConfig, "friendAddUrl">;

function valueOf(key: FunctionKey): string | undefined {
  return lineConfig[key]() || undefined;
}

function requireValue(key: ChannelKey): string {
  const value = valueOf(key);
  if (!value) {
    throw new Error(`LINE の設定 ${key} が未設定です(src/config/lib/line.config.ts)`);
  }
  return value;
}

/** LINE Login チャネルの設定（OAuth用） */
export function getLineLoginConfig() {
  return {
    channelId: requireValue("loginChannelId"),
    channelSecret: requireValue("loginChannelSecret"),
  };
}

/** LINE Messaging API チャネルの設定（Push通知・Webhook用） */
export function getLineMessagingConfig() {
  return {
    channelAccessToken: requireValue("messagingChannelAccessToken"),
    channelSecret: requireValue("messagingChannelSecret"),
  };
}

/** Messaging API チャネルの秘密(webhook の署名に使う)。未設定なら undefined(投げない: 提供元の項目の webhook.isConfigured が読む) */
export function getLineMessagingChannelSecret(): string | undefined {
  return valueOf("messagingChannelSecret");
}

/** LIFF ID（任意。未設定時は undefined を返す） */
export function getLiffId(): string | undefined {
  return valueOf("liffId");
}

/** 公式アカウントの友だち追加の URL(任意。未設定は undefined) */
export function getLineFriendAddUrl(): string | undefined {
  return lineConfig.friendAddUrl || undefined;
}
