// src/domains/core/auth/plugs/userLifecycle/providerAccount.ts
// 物理削除の直前(hardDeleting の tx の段)に、提供元(口 auth)のアカウントの id を送り箱に積む(auth.deleteAccount、D58 (2)・D37)。
// 行が消える前に id を読んで積み、提供元を消すのはコミットの後の送り箱(取引の中で提供元を呼ばない、D58 (4))。
// 対象は選んだ実装がアカウントを持つ利用者だけ(身元の表の providerAccountOf、02-6): 自前の実装・身元の無い利用者(デモ・外部ログインだけ)は飛ばす。
// カスタムトークンのアカウント(Firebase の uid = users.id、createFirebaseToken・localLogin が発行)も同じ段で auth.deleteCustomTokenAccount を積む:
// 発行と同じ条件(Firebase の鍵がある = customTokenAccountsExist、選んだ実装に依らない)。uid は本人の id。
// 口 auth を自前(local)に移した後は、その人の以前の Firebase のアカウントも auth.deleteFormerAccount で積む(身元の行から。退会・論理削除の人も):
// 発行元がこのプロジェクトの物だけ。uid = users.id の身元はカスタムトークンの側が消すので積まない(同じアカウントを 2 度積まない)。ほかの実装を選んでいる間は積まない
// 後の 2 つは、送り箱が閉じている(開く条件 D58 (5) の外: 自前の認証で Firebase の鍵だけある)か Firebase が未設定なら、
// 積まずに警告を 1 行残し(誰の事かは書かない)、物理削除は止めない(アカウントは残る)
// 管理の物理削除・user:hard-delete が全部ここを通る(退会はアカウントを消さない)。
// メールの提供元への写しはここに無い: 書き換える user の書き手が受け口 userProviderAccount の setLoginEmail を呼ぶ(資格の操作の 3 段)。電話番号は提供元へ写さない

import type { UserLifecycleItem } from "@/domains/core/user/types";
import { authBackendStatus, firebaseAccountIssuer } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { firebaseProjectId } from "@/lib/firebase/server";

import { listIdentitiesOfUser } from "../../services/server/connections/store";
import { isFormerBaseIssuer } from "../../services/server/identity/formerBase";
import { providerAccountOf } from "../../services/server/identity/identityReads";
import { customTokenAccountsExist } from "../../services/server/createFirebaseToken";
import { enqueueInTx, enqueueInTxIfOpen } from "../../services/server/outboxScope";

import type { DeleteAccountPayload } from "../outboxHandlers/deleteAccount";
import type { DeleteCustomTokenAccountPayload } from "../outboxHandlers/deleteCustomTokenAccount";
import type { DeleteFormerAccountPayload } from "../outboxHandlers/deleteFormerAccount";

/** 積めずにアカウントを残した仕事の種類 */
type KeptKind = "auth.deleteCustomTokenAccount" | "auth.deleteFormerAccount";

function warnKept(reason: "outbox_closed" | "firebase_not_configured", kinds: KeptKind[]): void {
  console.warn(JSON.stringify({ event: "firebase accounts kept on hard delete", domain: "auth", reason, kinds }));
}

/** 選んだ実装のアカウント(身元の表から。持たなければ積まない) */
async function enqueueProviderAccount(userId: string, tx: DbTransaction): Promise<void> {
  const account = await providerAccountOf(userId, tx);
  if (!account) return;
  const payload: DeleteAccountPayload = { v: 1, accountId: account.subject };
  await enqueueInTx(tx, { kind: "auth.deleteAccount", payload, idempotencyKey: `${userId}:${account.subject}` });
}

/** カスタムトークンのアカウント(uid = users.id)。鍵が無ければ作られないので積まない。false = 送り箱が閉で積めなかった */
async function enqueueCustomTokenAccount(userId: string, tx: DbTransaction): Promise<boolean> {
  if (!customTokenAccountsExist()) return true;
  const payload: DeleteCustomTokenAccountPayload = { v: 1, uid: userId };
  return (await enqueueInTxIfOpen(tx, { kind: "auth.deleteCustomTokenAccount", payload, idempotencyKey: userId })) !== null;
}

/** 自前に移す前の Firebase のアカウント。false = 送り箱が閉で積めなかった */
async function enqueueFormerAccounts(userId: string, tx: DbTransaction): Promise<boolean> {
  if (authBackendStatus.selected !== "local") return true;
  const former = (await listIdentitiesOfUser(userId, tx)).filter((row) => isFormerBaseIssuer(row.issuer));
  if (former.length === 0) return true;
  // projectId は設定から読む(Admin SDK を起こさない: 鍵の形の誤りで物理削除の取引を止めない)
  const projectId = customTokenAccountsExist() ? firebaseProjectId() : null;
  if (!projectId) {
    warnKept("firebase_not_configured", ["auth.deleteFormerAccount"]);
    return true;
  }
  const issuer = firebaseAccountIssuer(projectId);
  for (const { issuer: rowIssuer, subject } of former) {
    if (rowIssuer !== issuer || subject === userId) continue;
    const payload: DeleteFormerAccountPayload = { v: 1, uid: subject };
    const result = await enqueueInTxIfOpen(tx, { kind: "auth.deleteFormerAccount", payload, idempotencyKey: `${userId}:${subject}` });
    if (!result) return false;
  }
  return true;
}

export const item: UserLifecycleItem = {
  required: true,
  hardDeleting: {
    tx: async (event, tx) => {
      // 積んだ行は入口の合図が本体の後に 1 回押す(送り箱の enqueueOutbox が積む。保証は定期処理 outbox-dispatch)
      await enqueueProviderAccount(event.userId, tx);
      const kept: KeptKind[] = [];
      if (!(await enqueueCustomTokenAccount(event.userId, tx))) kept.push("auth.deleteCustomTokenAccount");
      if (!(await enqueueFormerAccounts(event.userId, tx))) kept.push("auth.deleteFormerAccount");
      if (kept.length > 0) warnKept("outbox_closed", kept);
    },
  },
};
