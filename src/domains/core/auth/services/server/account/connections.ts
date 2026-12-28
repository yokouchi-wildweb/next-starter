// src/domains/core/auth/services/server/account/connections.ts
//
// 連携サービス = 連携している外部アカウント(auth.account、D59 D54 (5) D112)。依存は createAccountConnections に渡す(単体テストは偽物、本物の束は ./index.ts)。
// - listConnections: 利用者の身元のうち、提供元の項目に当たる物(自前のパスワード・選んだ実装のメールのアカウントはつながりでない)を
//   [{ provider, label, displayName?, copiedAt?, uses: [{ name, grantedAt }], removable }] で。
//   表示名 = 情報の入れ物の項目 name(提供元の側でのその人の名前、メールは使わない)と写した時刻。設定 connectionsDisplay.showNames = false なら出さない(提供元と結んだ日だけ)
//   removable = 外せるか(最後のログインの方法の login は外せない)
// - removeMyConnectionUse: 提供元の名前 → その発行元の本人の身元 → removeConnectionUse(理由 user)。無い 404・最後のログイン 409

import { DomainError } from "@/lib/errors";

/** 情報の入れ物の表示名の項目 */
export const CONNECTION_NAME_INFO = "name";

export type AccountConnectionUse = { name: string; grantedAt: string };

export type AccountConnection = {
  /** 提供元の項目の名前(line・x・google …) */
  provider: string;
  label: string;
  /** 提供元の側でのその人の名前(showNames が false・届いていなければ無い) */
  displayName?: string;
  /** 表示名を写した時刻 */
  copiedAt?: string;
  uses: AccountConnectionUse[];
  /** false = この身元が最後のログインの方法(その login は外せない。ほかの用途は外せる) */
  removable: boolean;
};

type ProviderRef = { name: string; label: string; issuer: string };

export type AccountConnectionsDeps = {
  listIdentities: (userId: string) => Promise<Array<{ id: string; issuer: string; created_at: Date }>>;
  listGrants: (userId: string) => Promise<Array<{ identity_id: string; use: string; granted_at: Date }>>;
  listNames: (userId: string) => Promise<Array<{ identity_id: string; value: unknown; copied_at: Date }>>;
  /** login の許可を持つ身元の id(自前のパスワードの身元も) */
  loginIdentityIds: (userId: string) => Promise<string[]>;
  showNames: () => boolean;
  findProviderByIssuer: (issuer: string) => ProviderRef | null;
  findProvider: (name: string) => ProviderRef | null;
  findIdentityOfUser: (userId: string, issuer: string) => Promise<{ id: string } | null>;
  removeUse: (input: { userId: string; identityId: string; use: string }) => Promise<void>;
};

export function createAccountConnections(deps: AccountConnectionsDeps) {
  /** 本人のつながりの一覧(身元を結んだ順) */
  async function listConnections(userId: string): Promise<AccountConnection[]> {
    const [identities, grants, names, logins] = await Promise.all([
      deps.listIdentities(userId),
      deps.listGrants(userId),
      deps.showNames() ? deps.listNames(userId) : Promise.resolve([]),
      deps.loginIdentityIds(userId),
    ]);
    const result: AccountConnection[] = [];
    for (const identity of identities) {
      const provider = deps.findProviderByIssuer(identity.issuer);
      if (!provider) continue;
      const uses = grants
        .filter((grant) => grant.identity_id === identity.id)
        .map((grant) => ({ name: grant.use, grantedAt: grant.granted_at.toISOString() }));
      const lastLogin = logins.length === 1 && logins[0] === identity.id;
      const entry: AccountConnection = { provider: provider.name, label: provider.label, uses, removable: !lastLogin };
      const name = names.find((row) => row.identity_id === identity.id && typeof row.value === "string" && row.value.length > 0);
      if (name) {
        entry.displayName = name.value as string;
        entry.copiedAt = name.copied_at.toISOString();
      }
      result.push(entry);
    }
    return result;
  }

  /** 本人の提供元 × 用途の許可を外す */
  async function removeMyConnectionUse(input: { userId: string; provider: string; use: string }): Promise<void> {
    const provider = deps.findProvider(input.provider);
    const identity = provider ? await deps.findIdentityOfUser(input.userId, provider.issuer) : null;
    if (!identity) throw new DomainError("この接続は見つかりません", { status: 404 });
    await deps.removeUse({ userId: input.userId, identityId: identity.id, use: input.use });
  }

  return { listConnections, removeMyConnectionUse };
}

