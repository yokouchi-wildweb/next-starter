// src/domains/core/auth/plugs/userLifecycle/firebaseAccounts.ts
// 物理削除の直前(hardDeleting の tx の段)に、その人の Firebase のアカウントの id を送り箱に積む(D58 (2)・D37)。
// 行が消える前に id を読んで積み、Firebase から消すのはコミットの後の送り箱(取引の中で提供元を呼ばない、D58 (4))。積む物は 2 つ:
// - カスタムトークンのアカウント(uid = users.id、createFirebaseToken・localLogin が発行)= auth.deleteCustomTokenAccount。
//   発行と同じ条件(Firebase の鍵がある = customTokenAccountsExist)
// - 自前のパスワードに移る前の Firebase のアカウント = auth.deleteFormerAccount(身元の行から。退会・論理削除の人も)。
//   発行元がこのプロジェクトの物だけ。uid = users.id の身元はカスタムトークンの側が消すので積まない(同じアカウントを 2 度積まない)
// 送り箱が閉じているか Firebase が未設定なら、積まずに警告を 1 行残し(誰の事かは書かない)、物理削除は止めない(アカウントは残る)
// 管理の物理削除・user:hard-delete が全部ここを通る(退会はアカウントを消さない)。

import type { UserLifecycleItem } from "@/domains/core/user/types";
import { firebaseAccountIssuer } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { firebaseProjectId } from "@/lib/firebase/server";

import { listIdentitiesOfUser } from "../../services/server/connections/store";
import { isFormerBaseIssuer } from "../../services/server/identity/formerBase";
import { customTokenAccountsExist } from "../../services/server/createFirebaseToken";
import { enqueueInTxIfOpen } from "../../services/server/outboxScope";

import type { DeleteCustomTokenAccountPayload } from "../outboxHandlers/deleteCustomTokenAccount";
import type { DeleteFormerAccountPayload } from "../outboxHandlers/deleteFormerAccount";

/** 積めずにアカウントを残した仕事の種類 */
type KeptKind = "auth.deleteCustomTokenAccount" | "auth.deleteFormerAccount";

function warnKept(reason: "outbox_closed" | "firebase_not_configured", kinds: KeptKind[]): void {
  console.warn(JSON.stringify({ event: "firebase accounts kept on hard delete", domain: "auth", reason, kinds }));
}

/** カスタムトークンのアカウント(uid = users.id)。鍵が無ければ作られないので積まない。false = 送り箱が閉で積めなかった */
async function enqueueCustomTokenAccount(userId: string, tx: DbTransaction): Promise<boolean> {
  if (!customTokenAccountsExist()) return true;
  const payload: DeleteCustomTokenAccountPayload = { v: 1, uid: userId };
  return (await enqueueInTxIfOpen(tx, { kind: "auth.deleteCustomTokenAccount", payload, idempotencyKey: userId })) !== null;
}

/** 自前に移す前の Firebase のアカウント。false = 送り箱が閉で積めなかった */
async function enqueueFormerAccounts(userId: string, tx: DbTransaction): Promise<boolean> {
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
      const kept: KeptKind[] = [];
      if (!(await enqueueCustomTokenAccount(event.userId, tx))) kept.push("auth.deleteCustomTokenAccount");
      if (!(await enqueueFormerAccounts(event.userId, tx))) kept.push("auth.deleteFormerAccount");
      if (kept.length > 0) warnKept("outbox_closed", kept);
    },
  },
};
