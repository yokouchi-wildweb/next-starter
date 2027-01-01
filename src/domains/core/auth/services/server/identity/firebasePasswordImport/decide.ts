// src/domains/core/auth/services/server/identity/firebasePasswordImport/decide.ts
//
// Firebase のパスワードの持ち込み: アカウント 1 つをどうするかの判断(純粋。DB も Firebase も読まない)。
// - 人は身元の表(発行元 × uid)で引いた持ち主だけ。メールは確かめにだけ使い、結び付けには使わない
// - 移す = 一般の利用者(ロールの区分が admin でない人の全員)で、自前のパスワードがまだ無い人。凍結中の人(suspended・banned・
//   security_locked)も移して件数を分ける(状態は変えない。入れないのはログインの状態の判断)
// - 前に持ち込んだまま本人がまだ使っていない資格(方式 firebase-scrypt)は、Firebase の今の値に合わせる。ほかの自前のパスワードには触らない

import { getRoleCategory } from "@/domains/core/user/constants";
import { normalizeEmail } from "@/utils/normalizeEmail";

import type { AccountOwnerRow } from "../../connections/store";

/** Firebase のアカウントのうち読む欄(Admin SDK の UserRecord が満たす) */
export type FirebasePasswordAccount = {
  uid: string;
  email?: string;
  disabled: boolean;
  /** 読む権限が無い・パスワードを決めていない時は undefined */
  passwordHash?: string;
  passwordSalt?: string;
  providerData: ReadonlyArray<{ providerId: string }>;
};

/** 移さない理由 */
export const NOT_MOVED_REASONS = [
  "sharedUid",
  "notInDb",
  "softDeleted",
  "admin",
  "withdrawn",
  "pending",
  "ownPassword",
  "disabledAtFirebase",
  "emailMismatch",
  "noReadableHash",
] as const;
export type NotMovedReason = (typeof NOT_MOVED_REASONS)[number];

export type ImportDecision =
  /** 自前の資格を持たせる。frozen = 凍結中の人 */
  | { kind: "move"; userId: string; hash: string; frozen: boolean }
  /** 前に持ち込んだ値を今の値に替える。readHash = 読んだ値(そのままの時だけ書く) */
  | { kind: "refresh"; identityId: string; readHash: string; hash: string }
  | { kind: "unchanged" }
  /** 前に持ち込んだ値と比べる鍵が無い(試し走りだけ) */
  | { kind: "unchecked" }
  /** brought = 前に持ち込んだ資格が在る(触らずに残す)。userIds = そのアカウントの持ち主(notInDb は空、sharedUid は全員) */
  | { kind: "notMoved"; reason: NotMovedReason; brought: boolean; userIds: string[] };

/** Firebase の塩とハッシュ → 保存の値(読めなければ null)。鍵が無くて作れない時は関数ごと null */
export type MakeHash = ((source: { salt: string; hash: string }) => string | null) | null;

const OPEN_STATUSES: readonly string[] = ["active", "inactive"];

/** パスワードを持つアカウントか(カスタムトークン・電話・外部ログインだけの物は false) */
export const isPasswordAccount = (account: FirebasePasswordAccount): boolean =>
  Boolean(account.passwordHash) || account.providerData.some(({ providerId }) => providerId === "password");

function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  const normalized = normalizeEmail(a ?? "");
  return normalized !== "" && normalized === normalizeEmail(b ?? "");
}

function reasonOf(account: FirebasePasswordAccount, owners: readonly AccountOwnerRow[]): NotMovedReason | null {
  if (owners.length > 1) return "sharedUid";
  const [owner] = owners;
  if (!owner) return "notInDb";
  if (owner.deletedAt) return "softDeleted";
  if (getRoleCategory(owner.role) === "admin") return "admin";
  if (owner.status === "withdrawn" || owner.status === "pending") return owner.status;
  if (owner.own && owner.own.method !== "firebase-scrypt") return "ownPassword";
  // アプリでも止まっている人の無効は、止めた時に Firebase へ写した物なので理由にしない
  if (account.disabled && OPEN_STATUSES.includes(owner.status)) return "disabledAtFirebase";
  if (!sameEmail(account.email, owner.email)) return "emailMismatch";
  if (!account.passwordHash || !account.passwordSalt) return "noReadableHash";
  return null;
}

/** owners = そのアカウントの uid の持ち主(いつもは 0 か 1 人) */
export function decideImport(account: FirebasePasswordAccount, owners: readonly AccountOwnerRow[], makeHash: MakeHash): ImportDecision {
  const notMoved = (reason: NotMovedReason): ImportDecision => ({
    kind: "notMoved",
    reason,
    brought: owners.some(({ own }) => own?.method === "firebase-scrypt"),
    userIds: owners.map(({ userId }) => userId),
  });
  const reason = reasonOf(account, owners);
  if (reason) return notMoved(reason);
  const owner = owners[0];

  let hash = "";
  if (makeHash) {
    const made = makeHash({ salt: account.passwordSalt ?? "", hash: account.passwordHash ?? "" });
    if (made === null) return notMoved("noReadableHash");
    hash = made;
  }
  if (!owner.own) return { kind: "move", userId: owner.userId, hash, frozen: !OPEN_STATUSES.includes(owner.status) };
  if (!makeHash) return { kind: "unchecked" };
  if (owner.own.hash === hash) return { kind: "unchanged" };
  return { kind: "refresh", identityId: owner.own.identityId, readHash: owner.own.hash, hash };
}

function groupByUid(owners: readonly AccountOwnerRow[]): Map<string, AccountOwnerRow[]> {
  const grouped = new Map<string, AccountOwnerRow[]>();
  for (const owner of owners) grouped.set(owner.subject, [...(grouped.get(owner.subject) ?? []), owner]);
  return grouped;
}

/** 束の判断(uid → 判断)。読んだ時(./run.ts)と、鍵を取って読み直した時(./write.ts)の両方が使う */
export function decideAll(
  accounts: readonly FirebasePasswordAccount[],
  owners: readonly AccountOwnerRow[],
  makeHash: MakeHash,
): Map<string, ImportDecision> {
  const grouped = groupByUid(owners);
  return new Map(accounts.map((account) => [account.uid, decideImport(account, grouped.get(account.uid) ?? [], makeHash)]));
}
