// src/domains/core/auth/services/server/signup/target.ts
//
// 登録の相手を決める(券を開く時と本登録の送信の時に同じ判断をし直す、D76 の 3 つの時点のうち送る時・戻った時)。
// - 外部・自前の身元つきの券: 身元の表で引く。管理者が削除した(論理削除の)利用者 → 403 email_unavailable(D122)/ 本登録済み → 409 already_registered /
//   退会者 → 1 か所の判断(./withdrawn.ts)の後に戻す / 古い仮の行 pending → 戻す(Q9)/ 居ない → メールで同じ確かめ
//   (新しい身元のメールが退会者のものなら、その人に戻して身元を結ぶ D63 (1))
//   身元で見つけた人を戻す前に、同じ受信箱(ぴったり同じ・Gmail の点違い、D178)の本登録済みの人がほかに居れば 409(その人の手段で案内、D185)
// - メールの券: 正規化したメールの利用者(../duplicates)。論理削除の行だけ → 403 email_unavailable / 本登録済み → 409(当たった人の手段で案内)/
//   退会者・仮の行 → 戻す / 居ない → 新規
// - 戻す人の券が、その人の全セッション失効の境目(退会など)より前に開いた物なら 400 ticket_invalid(期限切れと同じ。フォームを見せる時・送る時)。
//   通すと行は戻るのに、券を開いた時刻を認証時刻にするセッションが境目で 401 になる。比べ方は ../session/invalidationBoundary.ts(同じ秒は通す)
// 戻しても名前の初期値は普通の登録と同じ(前の名前は使わない、D124)

import type { DbTransaction } from "@/lib/crud/server";

import { findAccountsByEmail } from "../duplicates";
import { findIdentityWithUser } from "../identity/findByIdentity";
import { isBeforeSessionInvalidation } from "../session/invalidationBoundary";
import { AlreadyRegisteredError, TicketInvalidError } from "./errors";
import { assertWithdrawnMayReturn, EmailUnavailableError } from "./withdrawn";

/** 新しく作る / 同じ users.id に戻す */
export type SignupTarget = { kind: "new" } | { kind: "return"; userId: string; status: "withdrawn" | "pending" };

export type ResolveTargetInput = {
  email: string | null;
  identity: { issuer: string; subject: string } | null;
  /** 提供元の項目(当たった人の手段の表示名) */
  providers: readonly { name: string; issuer: string; label: string }[];
  /** 読んだ登録の券を開いた時刻(本人を確かめた時刻)。null = これから券を開く(今確かめた) */
  ticketOpenedAt: Date | null;
  tx?: DbTransaction;
};

export type SignupTargetDeps = {
  findIdentityWithUser: typeof findIdentityWithUser;
  findAccountsByEmail: typeof findAccountsByEmail;
};

/** 戻す。券がその人の失効の境目より前に開いた物なら断る */
function returnTo(
  person: { userId: string; status: "withdrawn" | "pending"; sessionsInvalidatedAt?: Date | null },
  ticketOpenedAt: Date | null,
): SignupTarget {
  if (ticketOpenedAt && isBeforeSessionInvalidation(Math.floor(ticketOpenedAt.getTime() / 1000), person.sessionsInvalidatedAt)) {
    throw new TicketInvalidError();
  }
  return { kind: "return", userId: person.userId, status: person.status };
}

export function createResolveSignupTarget(deps: SignupTargetDeps) {
  return async function resolveSignupTarget(input: ResolveTargetInput): Promise<SignupTarget> {
    if (input.identity) {
      const found = await deps.findIdentityWithUser(input.identity, { tx: input.tx });
      if (found) {
        if (found.user.deletedAt) throw new EmailUnavailableError();
        const { id: userId, status, sessionsInvalidatedAt } = found.user;
        if (status !== "withdrawn" && status !== "pending") throw new AlreadyRegisteredError({ means: "none", providers: [] });
        if (status === "withdrawn") assertWithdrawnMayReturn();
        // 戻す人の行は本登録済みに数えないので、当たるのはほかの人だけ
        if (input.email) {
          const holder = await deps.findAccountsByEmail(input.email, { providers: input.providers, tx: input.tx });
          if (holder.registered) throw new AlreadyRegisteredError({ means: holder.means, providers: holder.providers });
        }
        return returnTo({ userId, status, sessionsInvalidatedAt }, input.ticketOpenedAt);
      }
    }
    if (!input.email) return { kind: "new" };
    const hit = await deps.findAccountsByEmail(input.email, { providers: input.providers, tx: input.tx });
    if (hit.unavailable) throw new EmailUnavailableError();
    if (hit.registered) throw new AlreadyRegisteredError({ means: hit.means, providers: hit.providers });
    if (!hit.returning) return { kind: "new" };
    if (hit.returning.status === "withdrawn") assertWithdrawnMayReturn();
    return returnTo(hit.returning, input.ticketOpenedAt);
  };
}
