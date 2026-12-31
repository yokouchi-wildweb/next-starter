// src/domains/core/auth/services/server/identity/formerBase.ts
//
// 身元の発行元が以前の土台の物かの 1 つの判断: 口 auth を自前(local)に移した後の、前の実装(Firebase など)のアカウント。
// 発行元の字面だけで決め(lib の accountBaseOf)、DB も提供元も env も読まない。身元の表の口(../connections/store.ts)と
// 以前の土台の人の判断(./formerAccount.ts)の両方が読むので、auth のほかのモジュールを読まない(読むと輪になる)

import { accountBaseOf, authBackendStatus } from "@/lib/authBackend/server";

/** 自前を選んでいて、発行元がほかの実装の物なら true(その身元ではもうログインできない)。ほかの実装を選んでいれば必ず false */
export function isFormerBaseIssuer(issuer: string): boolean {
  if (authBackendStatus.selected !== "local") return false;
  const base = accountBaseOf(issuer);
  return base !== null && base !== "local";
}
