// src/domains/core/auth/services/server/identity/firebasePasswordImport/run.ts
//
// Firebase のパスワードの持ち込みの流れと件数。一覧・読み・書きは呼び手が渡す(本物の束は ./index.ts、テストは偽物)。
// - 1 ページ(1000 件)ごとに持ち主を 1 回で読み、移す人は束(BUNDLE_SIZE)で、前の値を替える人は 1 人ずつ書く
// - 束が失敗したら全部が戻るので、1 人ずつやり直す: 1 人の失敗はほかの人に及ばず、件数は人の数のまま
// - 数えるのは書く所の最後の判断(鍵を取って読み直した後)。試し走りは読んだ時の判断
// - パスワードのアカウントは必ずどれか 1 つの件数に入る。和が合わなければ失敗で終わる
// 結果と記録に出すのは件数とコードだけ。だれを移さなかったかは、呼び手が onNotMoved を渡した時だけ、数える所で渡す

import type { AccountOwnerRow } from "../../connections/store";
import {
  decideAll,
  isPasswordAccount,
  NOT_MOVED_REASONS,
  type FirebasePasswordAccount,
  type ImportDecision,
  type MakeHash,
  type NotMovedReason,
} from "./decide";

/** 1 つの取引で移す人数 */
export const BUNDLE_SIZE = 200;
/** 1 人ずつ書く時に同時に進める数(接続プールの既定と同じ) */
const SINGLE_WRITES = 3;
/** 前に持ち込んだ資格を 1 回に読む数 */
const BROUGHT_PAGE = 1000;

export type ReasonCounts = Record<NotMovedReason, number>;

export type ImportCounts = {
  /** 見たアカウント(= withoutPassword + passwordAccounts) */
  seen: number;
  /** パスワードを持たないアカウント(カスタムトークンなど) */
  withoutPassword: number;
  /** パスワードを持つアカウント(= moved + movedFrozen + refreshed + unchanged + broughtUnchecked + notMoved の和 + broughtKept + failed) */
  passwordAccounts: number;
  moved: number;
  /** 移した人のうち凍結中(suspended・banned・security_locked)。moved には入れない */
  movedFrozen: number;
  /** 前に持ち込んだ値を、Firebase の今の値に替えた */
  refreshed: number;
  /** 前に持ち込んだ値が今の値と同じ */
  unchanged: number;
  /** 前に持ち込んだ値と比べる鍵が無い(試し走りだけ) */
  broughtUnchecked: number;
  notMoved: ReasonCounts;
  /** 前に持ち込んだ資格が在るが、今は移さない型。行は触らない */
  broughtKept: number;
  /** broughtKept の内訳 */
  broughtKeptBy: ReasonCounts;
  failed: number;
  /** 前に持ち込んだ資格の人のアカウントが Firebase に無い(和の外) */
  broughtGone: number;
  /** 同じく、アカウントは在るがパスワードを持たなくなった(和の外) */
  broughtNoPassword: number;
};

/** 移さなかった 1 アカウント(brought = 前に持ち込んだ資格が在って残した人) */
export type NotMovedPeople = { reason: NotMovedReason; brought: boolean; userIds: readonly string[] };

export type ImportStep = "list" | "owners" | "bundle" | "write" | "brought";

export type ImportDeps = {
  dryRun: boolean;
  makeHash: MakeHash;
  listPage(pageToken?: string): Promise<{ users: readonly FirebasePasswordAccount[]; pageToken?: string }>;
  readOwners(uids: readonly string[]): Promise<AccountOwnerRow[]>;
  /** 束を 1 つの取引で。返すのは読み直した後の判断(uid → 判断)。refresh は書かずに返す。投げたら何も書いていない */
  moveBundle(accounts: readonly FirebasePasswordAccount[]): Promise<Map<string, ImportDecision>>;
  /** 1 人を 1 つの取引で。返すのは書いた・書かなかった最後の判断 */
  writeOne(account: FirebasePasswordAccount): Promise<ImportDecision>;
  listBrought(page: { after: string | null; limit: number }): Promise<Array<{ identityId: string; subjects: string[] }>>;
  /** 失敗の記録。誤りの文は人の値を含みうるので、出すのは呼び手が取り出したコードだけ */
  logFailure(step: ImportStep, error: unknown): void;
  /** 移さないと数えるたびに 1 回。結果には入らない */
  onNotMoved?(people: NotMovedPeople): void;
};

/** stopped = 途中で止まった段(一覧・前に持ち込んだ資格の読み)。null = 最後まで見た */
export type ImportOutcome = { counts: ImportCounts; stopped: "list" | "brought" | null };

const noReasons = (): ReasonCounts => Object.fromEntries(NOT_MOVED_REASONS.map((reason) => [reason, 0])) as ReasonCounts;
const sumOf = (reasons: ReasonCounts): number => Object.values(reasons).reduce((total, n) => total + n, 0);

/** 件数の和が、読んだパスワードのアカウントの数と合うか */
export function countsAddUp(counts: ImportCounts): boolean {
  const { moved, movedFrozen, refreshed, unchanged, broughtUnchecked, notMoved, broughtKept, broughtKeptBy, failed } = counts;
  return (
    moved + movedFrozen + refreshed + unchanged + broughtUnchecked + sumOf(notMoved) + broughtKept + failed === counts.passwordAccounts &&
    sumOf(broughtKeptBy) === broughtKept &&
    counts.withoutPassword + counts.passwordAccounts === counts.seen
  );
}

async function inParallel<T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: SINGLE_WRITES }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
    }),
  );
}

export async function runPasswordImport(deps: ImportDeps): Promise<ImportOutcome> {
  const counts: ImportCounts = {
    seen: 0,
    withoutPassword: 0,
    passwordAccounts: 0,
    moved: 0,
    movedFrozen: 0,
    refreshed: 0,
    unchanged: 0,
    broughtUnchecked: 0,
    notMoved: noReasons(),
    broughtKept: 0,
    broughtKeptBy: noReasons(),
    failed: 0,
    broughtGone: 0,
    broughtNoPassword: 0,
  };
  /** 見た uid → パスワードを持つか(最後に、前に持ち込んだ資格の人のアカウントが在るかを見る) */
  const seenUids = new Map<string, boolean>();

  const count = (decision: ImportDecision): void => {
    if (decision.kind === "move") counts[decision.frozen ? "movedFrozen" : "moved"] += 1;
    else if (decision.kind === "refresh") counts.refreshed += 1;
    else if (decision.kind === "unchanged") counts.unchanged += 1;
    else if (decision.kind === "unchecked") counts.broughtUnchecked += 1;
    else {
      const { reason, brought, userIds } = decision;
      if (brought) {
        counts.broughtKept += 1;
        counts.broughtKeptBy[reason] += 1;
      } else counts.notMoved[reason] += 1;
      deps.onNotMoved?.({ reason, brought, userIds });
    }
  };
  const fail = (step: ImportStep, error: unknown, people: number): void => {
    counts.failed += people;
    deps.logFailure(step, error);
  };
  const writeSingly = (accounts: readonly FirebasePasswordAccount[]): Promise<void> =>
    inParallel(accounts, async (account) => {
      try {
        count(await deps.writeOne(account));
      } catch (error) {
        fail("write", error, 1);
      }
    });

  const handlePage = async (accounts: readonly FirebasePasswordAccount[]): Promise<void> => {
    if (accounts.length === 0) return;
    let decisions: Map<string, ImportDecision>;
    try {
      decisions = decideAll(accounts, await deps.readOwners(accounts.map(({ uid }) => uid)), deps.makeHash);
    } catch (error) {
      fail("owners", error, accounts.length);
      return;
    }
    const moving: FirebasePasswordAccount[] = [];
    const single: FirebasePasswordAccount[] = [];
    for (const account of accounts) {
      const decision = decisions.get(account.uid) as ImportDecision;
      if (deps.dryRun || (decision.kind !== "move" && decision.kind !== "refresh")) count(decision);
      else (decision.kind === "move" ? moving : single).push(account);
    }
    for (let start = 0; start < moving.length; start += BUNDLE_SIZE) {
      const bundle = moving.slice(start, start + BUNDLE_SIZE);
      try {
        const settled = await deps.moveBundle(bundle);
        for (const account of bundle) {
          const decision = settled.get(account.uid);
          // 読み直したら前の値を替える型に変わっていた人・答えに無い人は、1 人の形で
          if (!decision || decision.kind === "refresh") single.push(account);
          else count(decision);
        }
      } catch (error) {
        deps.logFailure("bundle", error);
        single.push(...bundle);
      }
    }
    await writeSingly(single);
  };

  let pageToken: string | undefined;
  do {
    let page: Awaited<ReturnType<ImportDeps["listPage"]>>;
    try {
      page = await deps.listPage(pageToken);
    } catch (error) {
      deps.logFailure("list", error);
      return { counts, stopped: "list" };
    }
    const accounts: FirebasePasswordAccount[] = [];
    for (const account of page.users) {
      const hasPassword = isPasswordAccount(account);
      counts.seen += 1;
      seenUids.set(account.uid, hasPassword);
      if (hasPassword) accounts.push(account);
      else counts.withoutPassword += 1;
    }
    counts.passwordAccounts += accounts.length;
    await handlePage(accounts);
    pageToken = page.pageToken;
  } while (pageToken);

  // 前に持ち込んだ資格の人で、アカウントが一覧に無かった・パスワードを持たなくなった人を数える(行は触らない)
  let after: string | null = null;
  for (;;) {
    let rows: Awaited<ReturnType<ImportDeps["listBrought"]>>;
    try {
      rows = await deps.listBrought({ after, limit: BROUGHT_PAGE });
    } catch (error) {
      deps.logFailure("brought", error);
      return { counts, stopped: "brought" };
    }
    for (const { subjects } of rows) {
      if (subjects.some((subject) => seenUids.get(subject) === true)) continue;
      if (subjects.some((subject) => seenUids.has(subject))) counts.broughtNoPassword += 1;
      else counts.broughtGone += 1;
    }
    if (rows.length < BROUGHT_PAGE) return { counts, stopped: null };
    after = rows[rows.length - 1].identityId;
  }
}
