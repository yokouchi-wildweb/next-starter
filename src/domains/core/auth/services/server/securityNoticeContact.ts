// src/domains/core/auth/services/server/securityNoticeContact.ts
//
// セキュリティの知らせ(auth.loginAdded・passwordChanged・emailChanged)の『お問い合わせ先』(D129 D131)。
// 値 = 事業の素性 @/business の company.email(運営会社のサポート・お問い合わせのメール)。送り手はここから vars.contactEmail を埋める。
// 空(business を blank で作って未記入)なら空のまま渡し、レイアウト alert が「お問い合わせ先: 」の行を描かない

import { business } from "@/business";

/** セキュリティの知らせに載せるお問い合わせ先のメールアドレス(空なら "") */
export function securityNoticeContact(): string {
  return business.company.email.trim();
}
