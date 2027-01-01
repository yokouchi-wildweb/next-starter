// src/utils/normalizeEmail.ts
//
// メールアドレスの正規化(auth.emailNormalize、D91 (a)): 前後の空白を除き、NFC にそろえて全体を小文字にする。
// Gmail の点(.)や + 以降は消さない(保存・送り先・ログインでは別のアドレス。同じ箱かを比べるのは ./gmailMailbox、D178)。比べる時・書く時はいつもこの値(auth と user の両方が読むので src/utils の単位)。
// users.email はこの形で保存する(02-10 から。部分一意 users_email_uq はこの値の 1 メール 1 アカウント、D73)。
// 保存する時も DB で比べる時もこの関数を通した値を使い、DB の側は保存した値をそのまま比べる(user の listActiveByNormalizedEmail)

/** 正規化したメールアドレス(空白だけ・空は空文字) */
export function normalizeEmail(value: string): string {
  return value.trim().normalize("NFC").toLowerCase();
}
