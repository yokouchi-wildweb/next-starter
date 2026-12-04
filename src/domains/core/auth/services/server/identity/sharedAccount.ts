// src/domains/core/auth/services/server/identity/sharedAccount.ts
//
// 提供元のアカウント(選んだ実装の身元 = providerAccountOf)を、ほかの利用者の行もまだ指しているか(T106、boardgame-site の写しの通し)。
// 提供元を呼ぶ userLifecycle の項目(providerAccount の削除・sessionInvalidation の取り消し / 止める)が先に読み、居れば呼ばずに監査に残す。
// - 古い列: 別の users の行の provider_uid が同じで、種類が選んだ実装の持つ物(Firebase の email・google.com …、custom を除く)
//   = 旧 separate の頃に 1 つの外部アカウントへ 2 行(確認の heldByOther の same_provider_uid_row)。D121 で残す古い列の読み手
//   (切り替え・D103 の守りの外ではここだけ。古い列を消す計画書 03 でこの読みも消す)
// - 身元の行: 別の利用者が同じ (issuer, subject) の身元を持つ(一意の索引 auth_identities_issuer_subject_idx があるので普通は空。守りとして見る)
// providerAccountForCall = 項目の入口: 提供元を呼んでよいアカウント(無い・共有なら null)。共有の時は監査 auth.provider_account.call_skipped
// (同じ tx、消す人と指しているほかの人の id・呼ばなかった送り箱の種類)。ほかの人の行を消した後の提供元のアカウントは人が片付ける

import { sql } from "drizzle-orm";

import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { FIREBASE_PROVIDER_TYPES } from "../issuerReading";
import { providerAccountOf, type CredentialAccount } from "./identityReads";

/** 提供元を呼ぶ送り箱の種類(監査に残す) */
export type ProviderAccountCall = "auth.deleteAccount" | "auth.revokeSessions" | "auth.disableAccount";

/** 選んだ実装のアカウントを古い列で指す種類(custom = デモのカスタムトークンは除く) */
const ACCOUNT_PROVIDER_TYPES: readonly string[] = FIREBASE_PROVIDER_TYPES.filter((type) => type !== "custom");

/** 同じ提供元のアカウントを指す、userId 以外の利用者の id(古い列・身元の行。並びは id) */
export async function otherHoldersOfAccount(userId: string, account: CredentialAccount, tx?: DbTransaction): Promise<string[]> {
  const types = sql.join(
    ACCOUNT_PROVIDER_TYPES.map((type) => sql`${type}`),
    sql`, `,
  );
  const rows = (await (tx ?? db).execute(sql`
    select u.id::text as user_id from users u
      where u.id <> ${userId}::uuid and u.provider_uid = ${account.subject} and u.provider_type::text in (${types})
    union
    select ai.user_id::text from auth_identities ai
      where ai.user_id <> ${userId}::uuid and ai.issuer = ${account.issuer} and ai.subject = ${account.subject}
    order by 1
  `)) as unknown as Array<{ user_id: string }>;
  return rows.map((row) => row.user_id);
}

/** 提供元を呼んでよい選んだ実装のアカウント。持たない = null、ほかの利用者も指す = 監査に残して null */
export async function providerAccountForCall(
  userId: string,
  calls: readonly ProviderAccountCall[],
  tx: DbTransaction,
): Promise<CredentialAccount | null> {
  const account = await providerAccountOf(userId, tx);
  if (!account) return null;
  const heldBy = await otherHoldersOfAccount(userId, account, tx);
  if (heldBy.length === 0) return account;
  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: "auth.provider_account.call_skipped",
    metadata: { calls: [...calls], issuer: account.issuer, heldBy },
    tx,
  });
  return null;
}
