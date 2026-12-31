// src/lib/phoneVerificationBackend/codeText.ts
// コードを送る文の 1 か所。サービス名・コード・期限だけを入れ、電話番号と URL は入れない(日本では電話番号の入った文を届けない業者がある)。
// 日本語の SMS は 1 通 70 字(UTF-16 の単位)なので、どのサービス名でも 1 通に収める

import { PHONE_CODE_TTL_SECONDS } from "./codeCore";
import { phoneVerificationBackendConfig } from "./config";

const MAX_LENGTH = 70;
const ELLIPSIS = "…";

/** コードを送る文。自分の業者で送る実装もこれを使う */
export function phoneCodeText(code: string): string {
  return composePhoneCodeText(phoneVerificationBackendConfig.serviceName, code);
}

export function composePhoneCodeText(serviceName: string, code: string): string {
  const compose = (head: string) => `${head}認証コード: ${code}\n${PHONE_CODE_TTL_SECONDS / 60}分間有効です。他の人に教えないでください。`;
  const name = serviceName.replace(/\s+/g, " ").trim();
  if (name === "") return compose("");
  // 縮めるのは名前だけ。コードと期限は欠かさない
  return compose(`【${shorten(name, MAX_LENGTH - compose("【】").length)}】`);
}

/** 絵文字や結合文字の途中で切らない */
function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let kept = "";
  for (const { segment } of new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text)) {
    if (kept.length + segment.length + ELLIPSIS.length > limit) break;
    kept += segment;
  }
  return kept.trimEnd() + ELLIPSIS;
}
