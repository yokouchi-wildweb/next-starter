// src/domains/core/auth/services/server/email/normalizeEmail.ts
//
// メールアドレスの正規化(auth.emailNormalize、D91 (a)): 前後の空白を除き、NFC にそろえて全体を小文字にする。
// Gmail の点(.)や + 以降は消さない(別のアドレスとして扱う)。比べる時・書く時はいつもこの値(auth / user の全部、呼び手を移すのは T69)。
// 保存済みの users.email はまだ大文字小文字が混じる(02-10 で小文字にそろえる)ので、DB で比べる側も同じ形にして比べる
// (user の listActiveByNormalizedEmail: lower(normalize(btrim(email), NFC)))

/** 正規化したメールアドレス(空白だけ・空は空文字) */
export function normalizeEmail(value: string): string {
  return value.trim().normalize("NFC").toLowerCase();
}
