// src/lib/mail/placeholderSender.ts
//
// 差出人のアドレスが見本(example.com)のままかの見分け。pnpm ops setup status(メール配信を未設定と出す)が入口 ./node から読む。送信の動きには使わない。

import { mailConfig } from "./config";

/** 見本のドメイン(既定の noreply@example.com と、fork 直後の business.mail の例)。例示用に取り置かれたドメインで、誰も送信元として認証できない */
const PLACEHOLDER_SENDER_DOMAIN = "example.com";

/** 見本のドメインのアドレスか(大文字小文字と前後の空白は見ない) */
export function isPlaceholderSender(address: string): boolean {
  return address.trim().toLowerCase().endsWith(`@${PLACEHOLDER_SENDER_DOMAIN}`);
}

/** 設定の差出人 defaultFrom(上流の上書きは business.mail.defaultFrom)が見本のままか */
export function isDefaultFromPlaceholder(): boolean {
  return isPlaceholderSender(mailConfig.defaultFrom);
}
