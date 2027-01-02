// src/lib/authBackend/accountBase.ts
// 身元の発行元の字面から、自前のアカウントか、自前のパスワードに移る前の Firebase のアカウントかを見分ける。字面だけで決め、env・SDK・提供元は読まない

import { LOCAL_AUTH_ISSUER } from "./identity";
import { isFirebaseAccountIssuer } from "./firebase/issuer";

/** アカウントの持ち主 */
export type AccountBase = "local" | "firebase";

/** 発行元の持ち主。外部の提供元(LINE・X・Google)と知らない発行元は null */
export function accountBaseOf(issuer: string): AccountBase | null {
  if (issuer === LOCAL_AUTH_ISSUER) return "local";
  if (isFirebaseAccountIssuer(issuer)) return "firebase";
  return null;
}
