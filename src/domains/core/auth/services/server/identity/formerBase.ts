// src/domains/core/auth/services/server/identity/formerBase.ts
//
// 身元の発行元が以前の土台の物かの 1 つの判断: 自前のパスワードに移る前の Firebase のアカウント。
// 発行元の字面だけで決め(lib の accountBaseOf)、DB も提供元も env も読まない。身元の表の口(../connections/store.ts)と
// 以前の土台の人の判断(./formerAccount.ts)の両方が読むので、auth のほかのモジュールを読まない(読むと輪になる)

import { accountBaseOf } from "@/lib/authBackend/server";

/** 発行元が以前の Firebase の物なら true(その身元ではもうログインできない)。自前・外部の提供元・知らない発行元は false */
export function isFormerBaseIssuer(issuer: string): boolean {
  return accountBaseOf(issuer) === "firebase";
}
