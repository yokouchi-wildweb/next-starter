// src/utils/gmailMailbox.ts
//
// 同じ Gmail の受信箱か(D178)。Gmail は @ の前の点を読み飛ばし、gmail.com と googlemail.com は同じ箱に届く。
// 正規化したメール(@/utils/normalizeEmail)から箱の名前(@ の前から点を除いた形)を返す。Gmail でなければ null。+ 以降は触らない。
// 使うのは「登録済みか・ほかの人の物か」を比べる時だけ: 保存する値・送り先・ログインと再設定の引き方は入力のアドレスのまま。
// DB の側の同じ式 = user の helpers/emailMatch.ts の sameGmailMailbox と索引 users_gmail_mailbox_idx(変える時は 3 つを一緒に)

/** 同じ受信箱に届く Gmail のドメイン */
const GMAIL_DOMAINS: readonly string[] = ["gmail.com", "googlemail.com"];

/** Gmail の箱の名前(点を除いた @ の前)。Gmail でない・@ が 1 つでない・@ の前が点だけなら null */
export function gmailMailboxOf(normalizedEmail: string): string | null {
  const parts = normalizedEmail.split("@");
  if (parts.length !== 2 || !GMAIL_DOMAINS.includes(parts[1])) return null;
  return parts[0].replaceAll(".", "") || null;
}
