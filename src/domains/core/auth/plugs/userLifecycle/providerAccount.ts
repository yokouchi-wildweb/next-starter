// src/domains/core/auth/plugs/userLifecycle/providerAccount.ts
// 物理削除の直前(hardDeleting の tx の段)に、提供元(口 auth)のアカウントの id を送り箱に積む(auth.deleteAccount、D58 (2)・D37)。
// 行が消える前に id を読んで積み、提供元を消すのはコミットの後の送り箱(取引の中で提供元を呼ばない、D58 (4))。
// 対象は選んだ実装がアカウントを持つ利用者だけ(身元の表の providerAccountOf、02-6): 自前の実装・身元の無い利用者(デモ・外部ログインだけ)は飛ばす。
// ほかの利用者の行も同じアカウントを指す時(旧 separate の頃の重複、T106)は積まずに監査 auth.provider_account.call_skipped(../../services/server/identity/sharedAccount.ts)。
// カスタムトークンのアカウント(Firebase の uid = users.id、createFirebaseToken・localLogin が発行)も同じ段で auth.deleteCustomTokenAccount を積む:
// 発行と同じ条件(Firebase の鍵がある = customTokenAccountsExist、選んだ実装に依らない)。uid は本人の id なので共有の守りは通さない。
// 送り箱が閉じていれば(開く条件 D58 (5) の外: 自前の認証で Firebase の鍵だけある)積まずに警告を 1 行残し、物理削除は止めない(アカウントは残る)
// 物理削除・user:hard-delete・切り替えの仮の行の削除が全部ここを通る(退会はアカウントを消さない)。
// メール・電話の提供元への写しはここに無い: 書き換える user の書き手が受け口 userProviderAccount の setLoginEmail / setLoginPhone を呼ぶ(資格の操作の 3 段)

import { queueAfterCommit } from "@/domains/core/user/services/server/lifecycle/transaction";
import type { UserLifecycleItem } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { providerAccountForCall } from "../../services/server/identity/sharedAccount";
import { customTokenAccountsExist } from "../../services/server/createFirebaseToken";
import { enqueueInTx, enqueueInTxIfOpen, kickQueued } from "../../services/server/outboxScope";

import type { DeleteAccountPayload } from "../outboxHandlers/deleteAccount";
import type { DeleteCustomTokenAccountPayload } from "../outboxHandlers/deleteCustomTokenAccount";

/** 選んだ実装のアカウント(身元の表から。持たない・ほかの利用者も指す時は積まない) */
async function enqueueProviderAccount(userId: string, tx: DbTransaction): Promise<string[]> {
  const account = await providerAccountForCall(userId, ["auth.deleteAccount"], tx);
  if (!account) return [];
  const payload: DeleteAccountPayload = { v: 1, accountId: account.subject };
  const { id, duplicate } = await enqueueInTx(tx, { kind: "auth.deleteAccount", payload, idempotencyKey: `${userId}:${account.subject}` });
  return duplicate ? [] : [id];
}

/** カスタムトークンのアカウント(uid = users.id)。鍵が無ければ作られないので積まない、送り箱が閉なら警告だけ */
async function enqueueCustomTokenAccount(userId: string, tx: DbTransaction): Promise<string[]> {
  if (!customTokenAccountsExist()) return [];
  const payload: DeleteCustomTokenAccountPayload = { v: 1, uid: userId };
  const result = await enqueueInTxIfOpen(tx, { kind: "auth.deleteCustomTokenAccount", payload, idempotencyKey: userId });
  if (!result) {
    console.warn(JSON.stringify({ event: "custom token account kept (outbox closed)", domain: "auth", userId }));
    return [];
  }
  return result.duplicate ? [] : [result.id];
}

export const item: UserLifecycleItem = {
  required: true,
  hardDeleting: {
    tx: async (event, tx) => {
      const queued = [...(await enqueueProviderAccount(event.userId, tx)), ...(await enqueueCustomTokenAccount(event.userId, tx))];
      // コミットの後に 1 回押す(保証は定期処理 outbox-dispatch)
      if (queued.length > 0) queueAfterCommit({ label: "auth/providerAccount.hardDeleting kick", run: async () => kickQueued(queued) });
    },
  },
};
