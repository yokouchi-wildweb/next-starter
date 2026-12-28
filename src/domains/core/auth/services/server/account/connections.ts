// src/domains/core/auth/services/server/account/connections.ts
//
// 連携サービス = 外部の提供元とのつながり(auth.account、D146 D147 D150 D151 (3) D59 D54 (5) D112)。依存は createAccountConnections に渡す
// (単体テストは偽物、本物の束は ./index.ts)。つながりは提供元ごとに 1 つ: 選べるのは［連携する］(開いた用途の足りない分を足す)と［解除］(全部外す)だけ。
// - listConnections: 開いた提供元(組の一覧に用途が 1 つでもある提供元。閉じた提供元は行を出さない D150)を 1 行ずつ、設定 connections の順で:
//   { provider, label, connected(開いた用途が全部付いている), displayName?(提供元の側でのその人の名前、設定 connectionsDisplay.showNames、D59),
//     soleLogin(この身元が最後のログインの方法 = 解除できない), stops(解除で止まる物 = 付いている用途の名前と label、1 用途 1 行),
//     missing(開いているのに付いていない用途), inAppBrowserUsable }。日付は出さない(D147)。メールは使わない
// - removeMyConnection: 提供元の名前 → その発行元の本人の身元 → removeConnection(理由 user: 用途の許可を全部外す)。無い 404・最後のログイン 409

import { DomainError } from "@/lib/errors";

/** 情報の入れ物の表示名の項目 */
export const CONNECTION_NAME_INFO = "name";

/** 解除で止まる物 1 行(付いている用途) */
export type AccountConnectionStop = { use: string; label: string };

export type AccountConnection = {
  /** 提供元の項目の名前(line・x・google …) */
  provider: string;
  label: string;
  /** 開いた用途が全部付いている(足りない用途があれば［連携する］で足りない分だけ足す) */
  connected: boolean;
  /** 提供元の側でのその人の名前(showNames が false・届いていない・つながっていなければ無い) */
  displayName?: string;
  /** この身元がその人の最後のログインの方法(［解除］の代わりに『ほかのログイン方法を追加すると解除できます』) */
  soleLogin: boolean;
  /** 解除で止まる物(付いている用途、1 用途 1 行。つながりが無ければ []) */
  stops: AccountConnectionStop[];
  /** 開いているのに付いていない用途の名前 */
  missing: string[];
  /** アプリ内ブラウザで使える提供元か(使えなければ［連携する］の前に案内) */
  inAppBrowserUsable: boolean;
};

/** 開いた提供元(組の一覧から、設定 connections の順) */
export type OpenConnectionProvider = {
  name: string;
  label: string;
  issuer: string;
  inAppBrowserUsable: boolean;
  /** 開いた用途とその label(用途の項目の label、無ければ名前) */
  uses: Array<{ use: string; label: string }>;
};

export type AccountConnectionsDeps = {
  openProviders: () => OpenConnectionProvider[];
  listIdentities: (userId: string) => Promise<Array<{ id: string; issuer: string; created_at: Date }>>;
  listGrants: (userId: string) => Promise<Array<{ identity_id: string; use: string; granted_at: Date }>>;
  listNames: (userId: string) => Promise<Array<{ identity_id: string; value: unknown; copied_at: Date }>>;
  /** login の許可を持つ身元の id(自前のパスワードの身元も) */
  loginIdentityIds: (userId: string) => Promise<string[]>;
  showNames: () => boolean;
  findProvider: (name: string) => { name: string; issuer: string } | null;
  findIdentityOfUser: (userId: string, issuer: string) => Promise<{ id: string } | null>;
  removeConnection: (input: { userId: string; identityId: string }) => Promise<void>;
};

export function createAccountConnections(deps: AccountConnectionsDeps) {
  /** 本人の連携の一覧(開いた提供元ごとに 1 行) */
  async function listConnections(userId: string): Promise<AccountConnection[]> {
    const [identities, grants, names, logins] = await Promise.all([
      deps.listIdentities(userId),
      deps.listGrants(userId),
      deps.showNames() ? deps.listNames(userId) : Promise.resolve([]),
      deps.loginIdentityIds(userId),
    ]);
    return deps.openProviders().map((provider) => {
      const identity = identities.find((row) => row.issuer === provider.issuer) ?? null;
      const granted = identity ? grants.filter((grant) => grant.identity_id === identity.id).map((grant) => grant.use) : [];
      const labelOf = (use: string) => provider.uses.find((item) => item.use === use)?.label ?? use;
      const missing = provider.uses.map((item) => item.use).filter((use) => !granted.includes(use));
      const entry: AccountConnection = {
        provider: provider.name,
        label: provider.label,
        connected: identity !== null && missing.length === 0,
        soleLogin: identity !== null && logins.length === 1 && logins[0] === identity.id,
        stops: granted.map((use) => ({ use, label: labelOf(use) })),
        missing,
        inAppBrowserUsable: provider.inAppBrowserUsable,
      };
      const name = identity
        ? names.find((row) => row.identity_id === identity.id && typeof row.value === "string" && row.value.length > 0)
        : undefined;
      if (name && granted.length > 0) entry.displayName = name.value as string;
      return entry;
    });
  }

  /** 本人の提供元のつながりを解く(用途の許可を全部外す) */
  async function removeMyConnection(input: { userId: string; provider: string }): Promise<void> {
    const provider = deps.findProvider(input.provider);
    const identity = provider ? await deps.findIdentityOfUser(input.userId, provider.issuer) : null;
    if (!identity) throw new DomainError("この接続は見つかりません", { status: 404 });
    await deps.removeConnection({ userId: input.userId, identityId: identity.id });
  }

  return { listConnections, removeMyConnection };
}
