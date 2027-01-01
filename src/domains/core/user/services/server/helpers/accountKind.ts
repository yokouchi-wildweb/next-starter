// src/domains/core/user/services/server/helpers/accountKind.ts
// 利用者のアカウントの種類を身元で判定する(受け口 userProviderAccount の項目、上流は auth の身元の表)。
// - local = 自前の身元(発行元 local)を持つ: 自前のパスワードで入る利用者(管理者、口 auth が local なら一般の利用者も)。管理者かどうかはロールの区分で見る
// - provider = 選んだ口 auth の実装(Firebase など)のアカウントを持つ
// - former = ソフトデリート済みで、以前の土台のアカウント(口 auth を自前に移す前の実装の物)を持つ。管理画面の作り直しだけが見る

import { authBackendStatus } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

import { providerAccountItem } from "../creation/console/providerAccount";

export type UserAccountKind = "local" | "provider" | "former";

/** 一般の利用者のメールとパスワードのアカウントの種類(口 auth が local なら自前の身元、ほかは選んだ実装のアカウント)。管理者はいつも local */
export function generalAccountKind(): Exclude<UserAccountKind, "former"> {
  return authBackendStatus.selected === "local" ? "local" : "provider";
}

/** 利用者がその種類のアカウントを持つか */
export async function accountKindIs(userId: string, kind: UserAccountKind, tx?: DbTransaction): Promise<boolean> {
  const item = providerAccountItem();
  const readers = { local: item.localAccountOf, provider: item.providerAccountOf, former: item.formerAccountOf };
  return (await readers[kind].call(item, userId, tx)) !== null;
}
