// src/domains/core/auth/services/server/signup/target.ts
//
// 登録の相手を決める(券を開く時と本登録の送信の時に同じ判断をし直す、D76 の 3 つの時点のうち送る時・戻った時)。
// - 外部・自前の身元つきの券: 身元の表で引く。管理者が削除した(論理削除の)利用者 → 403 email_unavailable(D122)/ 本登録済み → 409 already_registered /
//   退会者 → 1 か所の判断(./withdrawn.ts)の後に戻す / 古い仮の行 pending → 戻す(Q9)/ 居ない → メールで同じ確かめ
//   (新しい身元のメールが退会者のものなら、その人に戻して身元を結ぶ D63 (1))
// - メールの券: 正規化したメールの利用者(../duplicates)。論理削除の行だけ → 403 email_unavailable / 本登録済み → 409(当たった人の手段で案内)/
//   退会者・仮の行 → 戻す / 居ない → 新規
// 戻しても名前の初期値は普通の登録と同じ(前の名前は使わない、D124)

import type { DbTransaction } from "@/lib/crud/server";

import { findAccountsByEmail } from "../duplicates";
import { findIdentityWithUser } from "../identity/findByIdentity";
import { AlreadyRegisteredError } from "./errors";
import { assertWithdrawnMayReturn, EmailUnavailableError } from "./withdrawn";

/** 新しく作る / 同じ users.id に戻す */
export type SignupTarget = { kind: "new" } | { kind: "return"; userId: string; status: "withdrawn" | "pending" };

export type ResolveTargetInput = {
  email: string | null;
  identity: { issuer: string; subject: string } | null;
  /** 提供元の項目(当たった人の手段の表示名) */
  providers: readonly { name: string; issuer: string; label: string }[];
  tx?: DbTransaction;
};

export type SignupTargetDeps = {
  findIdentityWithUser: typeof findIdentityWithUser;
  findAccountsByEmail: typeof findAccountsByEmail;
};

export function createResolveSignupTarget(deps: SignupTargetDeps) {
  return async function resolveSignupTarget(input: ResolveTargetInput): Promise<SignupTarget> {
    if (input.identity) {
      const found = await deps.findIdentityWithUser(input.identity, { tx: input.tx });
      if (found) {
        if (found.user.deletedAt) throw new EmailUnavailableError();
        const status = found.user.status;
        if (status === "withdrawn") {
          assertWithdrawnMayReturn();
          return { kind: "return", userId: found.user.id, status };
        }
        if (status === "pending") return { kind: "return", userId: found.user.id, status };
        throw new AlreadyRegisteredError({ means: "none", providers: [] });
      }
    }
    if (!input.email) return { kind: "new" };
    const hit = await deps.findAccountsByEmail(input.email, { providers: input.providers, tx: input.tx });
    if (hit.unavailable) throw new EmailUnavailableError();
    if (hit.registered) throw new AlreadyRegisteredError({ means: hit.means, providers: hit.providers });
    if (!hit.returning) return { kind: "new" };
    if (hit.returning.status === "withdrawn") assertWithdrawnMayReturn();
    return { kind: "return", userId: hit.returning.userId, status: hit.returning.status };
  };
}
