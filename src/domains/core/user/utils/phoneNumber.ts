// src/domains/core/user/utils/phoneNumber.ts

/**
 * E.164形式の電話番号バリデーション正規表現
 * 例: +819012345678
 */
export const E164_PHONE_REGEX = /^\+[1-9]\d{1,14}$/;

/**
 * 電話番号がE.164形式かどうかを検証する
 */
export function isValidE164(phoneNumber: string): boolean {
  return E164_PHONE_REGEX.test(phoneNumber);
}

/** 日本の番号に国内の 0 を残した書き方の頭(+81 90… を +81 090… と書いた物) */
const JAPAN_WITH_NATIONAL_ZERO = "+810";

/**
 * 1 つの番号を 1 つの形にそろえる: 国内の 0 を残した日本の番号(+81090…)を +8190… にする。
 * ほかの国は渡されたまま(0 が番号の一部の国もある)。番号を比べる・探す・書く所は全部この形を使う
 */
export function normalizePhoneNumber(e164PhoneNumber: string): string {
  return e164PhoneNumber.startsWith(JAPAN_WITH_NATIONAL_ZERO) ? `+81${e164PhoneNumber.slice(JAPAN_WITH_NATIONAL_ZERO.length)}` : e164PhoneNumber;
}

/**
 * 同じ番号が保存されていることのある形の全部。新しく書く値はいつも先頭の形で、+810… は前に保存した行に残っていることがある。
 * 番号の途中までの値にも使える(前方一致の検索)
 */
export function phoneNumberForms(e164PhoneNumber: string): string[] {
  const normalized = normalizePhoneNumber(e164PhoneNumber);
  return normalized.startsWith("+81") ? [normalized, `${JAPAN_WITH_NATIONAL_ZERO}${normalized.slice(3)}`] : [normalized];
}

/**
 * 日本の電話番号をE.164形式に変換する
 * 例: 09012345678 → +819012345678
 *     090-1234-5678 → +819012345678
 */
export function formatToE164(phoneNumber: string, countryCode = "81"): string {
  // ハイフン、スペース、括弧を除去
  const cleaned = phoneNumber.replace(/[-\s()]/g, "");

  // 国番号つきなら形だけそろえる
  if (cleaned.startsWith("+")) {
    return normalizePhoneNumber(cleaned);
  }

  // 先頭の0を除去して国番号を付与
  const withoutLeadingZero = cleaned.replace(/^0/, "");
  return `+${countryCode}${withoutLeadingZero}`;
}

/**
 * E.164形式の電話番号を表示用にフォーマットする
 * 例: +819012345678 → 090-1234-5678
 */
export function formatForDisplay(e164PhoneNumber: string): string {
  const normalized = normalizePhoneNumber(e164PhoneNumber);
  // 日本の電話番号の場合
  if (normalized.startsWith("+81")) {
    const nationalNumber = normalized.slice(3);

    // 携帯電話（070, 080, 090）
    if (/^[789]0\d{8}$/.test(nationalNumber)) {
      return `0${nationalNumber.slice(0, 2)}-${nationalNumber.slice(2, 6)}-${nationalNumber.slice(6)}`;
    }

    // 固定電話（簡易フォーマット）
    return `0${nationalNumber}`;
  }

  // その他の国はそのまま返す
  return normalized;
}

/**
 * 電話番号をマスクする（最後の4桁以外を隠す）
 * 例: +819012345678 → +81******5678
 */
export function maskPhoneNumber(phoneNumber: string): string {
  if (phoneNumber.length <= 4) {
    return phoneNumber;
  }
  const visible = phoneNumber.slice(-4);
  const masked = "*".repeat(phoneNumber.length - 4);
  return masked + visible;
}

/**
 * 検索語が日本の電話番号(0 始まりの国内の形か +81…。途中まででもよい。ハイフン・空白・括弧は無視)なら、
 * 保存されている番号に前方一致で当てる形の全部を返す。電話番号でない検索語は空。
 * 「090-1234」で +81901234… の行にも、前に保存した +810901234… の行にも当てるために使う
 */
export function phoneSearchForms(query: string | null | undefined): string[] {
  const cleaned = (query ?? "").replace(/[-\s()]/g, "");
  return /^(0[1-9]\d*|\+81\d+)$/.test(cleaned) ? phoneNumberForms(formatToE164(cleaned)) : [];
}
