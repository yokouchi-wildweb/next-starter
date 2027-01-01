// src/domains/core/auth/services/server/duplicates/findAccountsByEmail.ts
//
// 同じメールの利用者が居るかと、居ればその人のログインの手段(D86 D91 (c)、auth.signupFlow の重複の確かめ)。
// 確かめる所: 確かめのリンクを送る時(POST /api/auth/links/signup)・外部の提供元からの戻り・最後は DB の一意 users_email_uq。
// - メールは正規化して比べる(normalizeEmail。users.email はこの形で保存する = 部分一意 users_email_uq なので、
//   user の listBySameMailbox は正規化した入力を保存した値と比べる)。読む行は一意が数える行の全部(論理削除の行も、D73)
// - Gmail は点違いの行も同じ人と見る(D178)。選び方: 本登録済みが 1 人でも居れば当たり(ぴったり同じ行が先)→
//   居なければ、ぴったり同じ行が在ればその行だけで決める(点違いの退会者を戻すと、入力のアドレスが一意にぶつかる)→ 無ければ点違いの行を下の順で
// - 論理削除の行(管理者の削除)だけが持つアドレス = unavailable(D122: 呼び手は断る ../signup/withdrawn.ts EmailUnavailableError、
//   戻さず作り直さない。管理者の削除は本人の退会ではない = D63 の戻す・断るの外)。送信で一意にぶつかる 500 にしない
// - 当たり = 本登録済みの状態(USER_REGISTERED_STATUSES)の利用者。退会済みだけの時は withdrawn: true(当たりにしない、
//   戻すか断るかは身元を確かめた後の 1 つの判断 ../signup/withdrawn.ts)。登録の途中(pending)の古い行は当たりにせず、returning で返す
//   (登録の送信が同じ users.id に戻す。仮の行は 02-9 の切り替えで消え、今は作られない = 古い行が残っている時だけ返る)
// - 手段: パスワードを持つ(自前の資格 または 選んだ実装のメールとパスワードのアカウント、以前の土台の人も)→ password(パスワードでログイン)。無ければ外部の身元の提供元(providers: 名前と表示名)
//   の並び(『このメールアドレスは LINE で登録されています』)。提供元の項目は呼び手が渡す(ドメインは wiring を読まない)、
//   項目の無い発行元は発行元の字面を名前と表示名にする
// 依存は createFindAccountsByEmail に渡す(本物の束は ./index.ts)

import type { DbTransaction } from "@/lib/crud/server";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";

import { normalizeEmail } from "@/utils/normalizeEmail";

/** 当たった利用者のログインの手段 */
export type AccountMeans = "password" | "providers" | "none";

export type DuplicateProvider = { name: string; label: string };

export type DuplicateCheckResult = {
  /** 本登録済みの利用者が居る(当たり) */
  registered: boolean;
  /** 当たった人のログインの手段。none = 当たり無し、または手段を持たない利用者(デモなど、案内は登録済みだけ) */
  means: AccountMeans;
  /** means providers の時の提供元(ほかは空) */
  providers: DuplicateProvider[];
  /** 本登録済みは居ないが、退会済みの利用者が居る */
  withdrawn: boolean;
  /** 生きている行が無く、論理削除の行(管理者の削除)だけがこのメールを持つ(D122: 断る) */
  unavailable: boolean;
  /** 本登録済みは居ないが、戻せる行(退会者、無ければ古い仮の行 pending)が居る。登録の送信は同じ users.id に戻す。
   * sessionsInvalidatedAt = その人の全セッション失効の境目(../signup/target.ts が登録の券の古さと比べる) */
  returning: { userId: string; status: "withdrawn" | "pending"; sessionsInvalidatedAt: Date | null } | null;
  /** 当たった利用者(本登録済み、無ければ退会済み)の id。画面には出さない */
  userId: string | null;
};

/** 読む利用者の最小の形 */
export type DuplicateUserRow = { id: string; email: string | null; status: string; createdAt?: Date | null; deletedAt?: Date | null; sessionsInvalidatedAt?: Date | null };

export type FindAccountsDeps = {
  /** 正規化したメールと同じ受信箱の行の全部(論理削除の行も。deletedAt で見分ける) */
  listUsers: (normalizedEmail: string, tx?: DbTransaction) => Promise<DuplicateUserRow[]>;
  isRegistered: (status: string) => boolean;
  /** パスワードを持つか(自前の資格 または 選んだ実装のメールのアカウント) */
  hasPassword: (userId: string, tx?: DbTransaction) => Promise<boolean>;
  /** 利用者の身元の発行元 */
  issuersOf: (userId: string, tx?: DbTransaction) => Promise<string[]>;
};

export type FindAccountsOptions = {
  /** 提供元の項目(issuer → 名前・表示名)。呼び手が connectionProviderRegistry.list() などから渡す */
  providers: readonly { name: string; issuer: string; label: string }[];
  tx?: DbTransaction;
};

const returningOf = (row: DuplicateUserRow, status: "withdrawn" | "pending") => ({ userId: row.id, status, sessionsInvalidatedAt: row.sessionsInvalidatedAt ?? null });

const NONE: DuplicateCheckResult = { registered: false, means: "none", providers: [], withdrawn: false, unavailable: false, userId: null, returning: null };

export function createFindAccountsByEmail(deps: FindAccountsDeps) {
  return async function findAccountsByEmail(email: string, options: FindAccountsOptions): Promise<DuplicateCheckResult> {
    const normalized = normalizeEmail(email);
    if (!normalized) return NONE;
    const found = await deps.listUsers(normalized, options.tx);
    const exact = found.filter((row) => row.email === normalized);
    const hit = [...exact, ...found].find((row) => !row.deletedAt && deps.isRegistered(row.status));
    if (!hit) {
      const all = exact.length > 0 ? exact : found;
      const rows = all.filter((row) => !row.deletedAt);
      const deleted = rows.length === 0 ? all.find((row) => row.deletedAt) : undefined;
      if (deleted) return { ...NONE, unavailable: true, userId: deleted.id };
      const withdrawn = rows.find((row) => row.status === "withdrawn");
      if (withdrawn) return { ...NONE, withdrawn: true, userId: withdrawn.id, returning: returningOf(withdrawn, "withdrawn") };
      const pending = rows.find((row) => row.status === "pending");
      return pending ? { ...NONE, userId: pending.id, returning: returningOf(pending, "pending") } : NONE;
    }
    if (await deps.hasPassword(hit.id, options.tx)) {
      return { ...NONE, registered: true, means: "password", userId: hit.id };
    }
    const byIssuer = new Map(options.providers.map((item) => [item.issuer, item]));
    const seen = new Set<string>();
    const providers: DuplicateProvider[] = [];
    for (const issuer of await deps.issuersOf(hit.id, options.tx)) {
      if (issuer === LOCAL_AUTH_ISSUER) continue;
      const item = byIssuer.get(issuer);
      const entry = item ? { name: item.name, label: item.label } : { name: issuer, label: issuer };
      if (seen.has(entry.name)) continue;
      seen.add(entry.name);
      providers.push(entry);
    }
    return { ...NONE, registered: true, means: providers.length > 0 ? "providers" : "none", providers, userId: hit.id };
  };
}
