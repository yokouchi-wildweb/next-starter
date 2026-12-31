// src/domains/core/auth/plugs/userLifecycle/providerAccount.ts
// 物理削除の直前(hardDeleting の tx の段)に、提供元(口 auth)のアカウントの id を送り箱に積む(auth.deleteAccount、D58 (2)・D37)。
// 行が消える前に id を読んで積み、提供元を消すのはコミットの後の送り箱(取引の中で提供元を呼ばない、D58 (4))。
// 対象は選んだ実装がアカウントを持つ利用者だけ(身元の表の providerAccountOf、02-6): 自前の実装・身元の無い利用者(デモ・外部ログインだけ)は飛ばす。
// カスタムトークンのアカウント(Firebase の uid = users.id、createFirebaseToken・localLogin が発行)も同じ段で auth.deleteCustomTokenAccount を積む:
// 発行と同じ条件(Firebase の鍵がある = customTokenAccountsExist、選んだ実装に依らない)。uid は本人の id。
// 送り箱が閉じていれば(開く条件 D58 (5) の外: 自前の認証で Firebase の鍵だけある)積まずに警告を 1 行残し、物理削除は止めない(アカウントは残る)
// 管理の物理削除・user:hard-delete が全部ここを通る(退会はアカウントを消さない)。
// メール・電話の提供元への写しはここに無い: 書き換える user の書き手が受け口 userProviderAccount の setLoginEmail / setLoginPhone を呼ぶ(資格の操作の 3 段)

import type { UserLifecycleItem } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { providerAccountOf } from "../../services/server/identity/identityReads";
import { customTokenAccountsExist } from "../../services/server/createFirebaseToken";
import { enqueueInTx, enqueueInTxIfOpen } from "../../services/server/outboxScope";

import type { DeleteAccountPayload } from "../outboxHandlers/deleteAccount";
import type { DeleteCustomTokenAccountPayload } from "../outboxHandlers/deleteCustomTokenAccount";

/** 選んだ実装のアカウント(身元の表から。持たなければ積まない) */
async function enqueueProviderAccount(userId: string, tx: DbTransaction): Promise<void> {
  const account = await providerAccountOf(userId, tx);
  if (!account) return;
  const payload: DeleteAccountPayload = { v: 1, accountId: account.subject };
  await enqueueInTx(tx, { kind: "auth.deleteAccount", payload, idempotencyKey: `${userId}:${account.subject}` });
}

/** カスタムトークンのアカウント(uid = users.id)。鍵が無ければ作られないので積まない、送り箱が閉なら警告だけ */
async function enqueueCustomTokenAccount(userId: string, tx: DbTransaction): Promise<void> {
  if (!customTokenAccountsExist()) return;
  const payload: DeleteCustomTokenAccountPayload = { v: 1, uid: userId };
  const result = await enqueueInTxIfOpen(tx, { kind: "auth.deleteCustomTokenAccount", payload, idempotencyKey: userId });
  if (!result) console.warn(JSON.stringify({ event: "custom token account kept (outbox closed)", domain: "auth", userId }));
}

export const item: UserLifecycleItem = {
  required: true,
  hardDeleting: {
    tx: async (event, tx) => {
      // 積んだ行は入口の合図が本体の後に 1 回押す(送り箱の enqueueOutbox が積む。保証は定期処理 outbox-dispatch)
      await enqueueProviderAccount(event.userId, tx);
      await enqueueCustomTokenAccount(event.userId, tx);
    },
  },
};
