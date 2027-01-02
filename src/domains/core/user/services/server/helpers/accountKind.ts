// src/domains/core/user/services/server/helpers/accountKind.ts
// 利用者のアカウントの種類を身元で判定する(受け口 userProviderAccount の項目、上流は auth の身元の表)。
// - local = 自前の身元(発行元 local)を持つ: 自前のパスワードで入る利用者(管理者も一般の利用者も)。管理者かどうかはロールの区分で見る
// - former = ソフトデリート済みで、以前の土台のアカウント(自前のパスワードに移る前の Firebase の物)を持つ。管理画面の作り直しだけが見る

import type { DbTransaction } from "@/lib/crud/server";

import { providerAccountItem } from "../creation/console/providerAccount";

export type UserAccountKind = "local" | "former";

/** 利用者がその種類のアカウントを持つか */
export async function accountKindIs(userId: string, kind: UserAccountKind, tx?: DbTransaction): Promise<boolean> {
  const item = providerAccountItem();
  const readers = { local: item.localAccountOf, former: item.formerAccountOf };
  return (await readers[kind].call(item, userId, tx)) !== null;
}
