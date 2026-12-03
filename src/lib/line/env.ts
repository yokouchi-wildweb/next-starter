// src/lib/line/env.ts

/**
 * LINE連携に必要な環境変数を取得する。
 * 未設定の環境変数がある場合は実行時にエラーをスローする。
 */

function getEnvOrThrow(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`環境変数 ${key} が設定されていません`);
  }
  return value;
}

/** LINE Login チャネルの設定（OAuth用） */
export function getLineLoginConfig() {
  return {
    channelId: getEnvOrThrow("LINE_LOGIN_CHANNEL_ID"),
    channelSecret: getEnvOrThrow("LINE_LOGIN_CHANNEL_SECRET"),
  };
}

/** LINE Messaging API チャネルの設定（Push通知・Webhook用） */
export function getLineMessagingConfig() {
  return {
    channelAccessToken: getEnvOrThrow("LINE_MESSAGING_CHANNEL_ACCESS_TOKEN"),
    channelSecret: getEnvOrThrow("LINE_MESSAGING_CHANNEL_SECRET"),
  };
}

/** Messaging API チャネルの秘密(webhook の署名に使う)。未設定なら undefined(投げない: 提供元の項目の webhook.isConfigured が読む) */
export function getLineMessagingChannelSecret(): string | undefined {
  return process.env.LINE_MESSAGING_CHANNEL_SECRET || undefined;
}

/** LIFF ID（クライアント側で使用、任意。未設定時は undefined を返す） */
export function getLiffId(): string | undefined {
  return process.env.LIFF_ID || undefined;
}
