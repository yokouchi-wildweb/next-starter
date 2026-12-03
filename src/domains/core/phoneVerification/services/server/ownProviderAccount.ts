// src/domains/core/phoneVerification/services/server/ownProviderAccount.ts
// 電話番号の証明(照合した ID トークン)がログイン中の利用者自身の提供元のアカウントのものかの判定(純粋な関数)

/** セッションが運ぶ身元(auth の SessionCarried.identity と同じ形) */
export type CarriedIdentity = { issuer: string; subject: string };

export type OwnProviderAccountInput = {
  /** 照合した証明の身元(VerifiedCredential の accountId・issuer) */
  verified: { accountId: string; issuer: string };
  /** セッションの利用者の id(users.id) */
  userId: string;
  /** 証明の発行元でのその利用者の身元(auth の身元の表 identityFor(userId, verified.issuer))。無ければ null */
  accountIdentity: CarriedIdentity | null;
  /** セッションのトークンが運ぶ身元。新しいクレームの無いトークン = null */
  identity: CarriedIdentity | null;
};

/**
 * どれかに当たれば利用者自身のアカウント:
 * (a) accountId === users.id: アプリが発行するカスタムトークンのアカウント(useFirebaseAuthSync が Firebase のセッションの無い
 *     利用者をこれでサインインさせる。LINE などの外部ログイン・自前の利用者・セッションが切れた後の利用者の証明はこの uid になる)
 * (b) 身元を運ぶトークン: 発行者と subject が証明と同じ
 * (c) 身元を運ばないトークン: 証明の発行元でのその利用者の身元(身元の表)の subject が証明と同じ
 */
export function isOwnProviderAccount({ verified, userId, accountIdentity, identity }: OwnProviderAccountInput): boolean {
  if (verified.accountId === userId) return true;
  if (identity) return identity.issuer === verified.issuer && identity.subject === verified.accountId;
  return accountIdentity !== null && accountIdentity.issuer === verified.issuer && accountIdentity.subject === verified.accountId;
}
