// src/lib/authBackend/accountBase.ts
// 身元の発行元の字面から、どの実装のアカウントかを見分ける(選んでいない実装の物も)。字面だけで決め、env・SDK・提供元は読まない。
// 知っているのは上流の実装だけ: 選択表が選んだ実装しか読み込まないので、フォークが足した plugs/auth/<名前> は null になる

import { LOCAL_AUTH_ISSUER } from "./adapter";
import { isFirebaseAccountIssuer } from "./firebase/issuer";

/** 上流の実装の名前(plugs/auth のファイル名と同じ) */
export type AccountBase = "local" | "firebase";

/** 発行元の持ち主の実装。外部の提供元(LINE・X・Google)と知らない発行元は null */
export function accountBaseOf(issuer: string): AccountBase | null {
  if (issuer === LOCAL_AUTH_ISSUER) return "local";
  if (isFirebaseAccountIssuer(issuer)) return "firebase";
  return null;
}
