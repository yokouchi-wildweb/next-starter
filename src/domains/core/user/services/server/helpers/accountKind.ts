// src/domains/core/user/services/server/helpers/accountKind.ts
// 利用者のアカウントの種類を身元で判定する(受け口 userProviderAccount の項目、上流は auth の身元の表)。
// - local = 自前の身元(発行元 local)を持つ: 自前のパスワードで入る利用者(管理者、口 auth が local なら一般の利用者も)。管理者かどうかはロールの区分で見る
// - provider = 選んだ口 auth の実装(Firebase など)のアカウントを持つ

import { authBackendStatus } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";

import { providerAccountItem } from "../creation/console/providerAccount";

export type UserAccountKind = "local" | "provider";

/** 一般の利用者のメールとパスワードのアカウントの種類(口 auth が local なら自前の身元、ほかは選んだ実装のアカウント)。管理者はいつも local */
export function generalAccountKind(): UserAccountKind {
  return authBackendStatus.selected === "local" ? "local" : "provider";
}

/** 利用者がその種類のアカウントを持つか */
export async function accountKindIs(userId: string, kind: UserAccountKind, tx?: DbTransaction): Promise<boolean> {
  const item = providerAccountItem();
  const account = kind === "local" ? await item.localAccountOf(userId, tx) : await item.providerAccountOf(userId, tx);
  return account !== null;
}
