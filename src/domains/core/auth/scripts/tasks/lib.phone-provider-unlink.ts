// src/domains/core/auth/scripts/tasks/lib.phone-provider-unlink.ts
// タスク auth:phone-provider-unlink の中身。提供元の一覧・持ち主の確かめ・電話を外す操作は呼び手が渡す(テストは偽物を渡す)。
// 結果と記録に出すのは件数と誤りのコードだけ(番号・メール・アカウントの id は出さない。SDK や DB の誤りの文はそれらを含みうるので使わない)

import { hasFirebaseErrorCode } from "@/lib/firebase";
import { TaskNotStartedError, TaskRerunnableError } from "@/lib/task";

export const USAGE =
  "使い方: pnpm task auth:phone-provider-unlink(試し走り。件数だけ出す。--dry-run も同じ) | pnpm task auth:phone-provider-unlink -- --apply(本実行)";

/** 書くのは --apply だけの時。知らない引数と、--apply と --dry-run の両方は始める前に止める */
export function parseArgs(args: readonly string[]): { dryRun: boolean } {
  const given = args.filter((arg) => arg !== "--");
  // 知らない引数の値は文に出さない(番号や id を打ち間違えても記録に残さない)
  if (given.some((arg) => arg !== "--apply" && arg !== "--dry-run")) throw new TaskNotStartedError(`知らない引数があります。${USAGE}`);
  const apply = given.includes("--apply");
  if (apply && given.includes("--dry-run")) throw new TaskNotStartedError(`--apply と --dry-run は一緒に使えません。${USAGE}`);
  return { dryRun: !apply };
}

/** 一覧の 1 件のうち読む欄(Firebase の UserRecord が満たす) */
export type ProviderAccount = {
  uid: string;
  phoneNumber?: string;
  providerData: ReadonlyArray<{ providerId: string }>;
};

export type UnlinkCounts = {
  /** 見たアカウント */
  seen: number;
  /** 電話の付いたアカウント(= 外した(外す)+ notOurs + gone + failed) */
  withPhone: number;
  /** 外した数(試し走りは外す予定の数) */
  unlinked: number;
  /** アプリの利用者の物ではない(触らない) */
  notOurs: number;
  /** 外す前に提供元から消えていた(失敗ではない) */
  gone: number;
  /** 持ち主を確かめられない・外せない */
  failed: number;
};

export type FailureStep = "list" | "ownership" | "unlink";

export type UnlinkDeps = {
  dryRun: boolean;
  listPage(pageToken?: string): Promise<{ users: readonly ProviderAccount[]; pageToken?: string }>;
  isAppAccount(accountId: string): Promise<boolean>;
  unlinkPhone(accountId: string): Promise<void>;
  logFailure(failure: { step: FailureStep; code: string }): void;
};

/** 出してよいコードの形: Firebase の名前・SQLSTATE・node の通信の誤り。ほかの形は出さない */
const SAFE_CODE = /^(?:(?:auth|app)\/[a-z-]{1,60}|[0-9A-Z]{5}|E[A-Z_]{2,30})$/;

/** 誤りのコードだけを取り出す(包まれた誤りは cause をたどる)。無い・形が違う = "unknown" */
export function errorCodeOf(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const { code, errorInfo, cause } = current as { code?: unknown; errorInfo?: { code?: unknown }; cause?: unknown };
    for (const candidate of [code, errorInfo?.code]) {
      if (typeof candidate === "string" && SAFE_CODE.test(candidate)) return candidate;
    }
    current = cause;
  }
  return "unknown";
}

const hasPhone = (account: ProviderAccount): boolean =>
  Boolean(account.phoneNumber) || account.providerData.some((provider) => provider.providerId === "phone");

/** 結果の形。試し走りは unlinked の代わりに wouldUnlink */
function resultOf(dryRun: boolean, { unlinked, ...counts }: UnlinkCounts): Record<string, unknown> {
  return { dryRun, ...counts, ...(dryRun ? { wouldUnlink: unlinked } : { unlinked }) };
}

/**
 * 全アカウントを 1 ページずつ見て、アプリの利用者の物から電話を外す。1 件の失敗は数えて続ける。
 * 失敗が残る・一覧が途中で取れない = TaskRerunnableError(件数つき)。済んだアカウントは次に電話なしと見えるので何度でも打てる
 */
export async function unlinkPhoneProviders(deps: UnlinkDeps): Promise<Record<string, unknown>> {
  const counts: UnlinkCounts = { seen: 0, withPhone: 0, unlinked: 0, notOurs: 0, gone: 0, failed: 0 };

  const handle = async (account: ProviderAccount): Promise<void> => {
    counts.seen += 1;
    if (!hasPhone(account)) return;
    counts.withPhone += 1;
    let step: FailureStep = "ownership";
    try {
      if (!(await deps.isAppAccount(account.uid))) {
        counts.notOurs += 1;
        return;
      }
      step = "unlink";
      if (!deps.dryRun) await deps.unlinkPhone(account.uid);
      counts.unlinked += 1;
    } catch (error) {
      if (step === "unlink" && hasFirebaseErrorCode(error, "auth/user-not-found")) {
        counts.gone += 1;
        return;
      }
      counts.failed += 1;
      deps.logFailure({ step, code: errorCodeOf(error) });
    }
  };

  let pageToken: string | undefined;
  do {
    let page: Awaited<ReturnType<UnlinkDeps["listPage"]>>;
    try {
      page = await deps.listPage(pageToken);
    } catch (error) {
      const code = errorCodeOf(error);
      deps.logFailure({ step: "list", code });
      throw new TaskRerunnableError(`アカウントの一覧を最後まで取れませんでした(${code})。もう一度同じ命令を打てます`, resultOf(deps.dryRun, counts));
    }
    for (const account of page.users) await handle(account);
    pageToken = page.pageToken;
  } while (pageToken);

  if (counts.failed > 0) {
    throw new TaskRerunnableError(`${counts.failed} 件が失敗しました(コードは上の記録)。もう一度同じ命令を打てます`, resultOf(deps.dryRun, counts));
  }
  return resultOf(deps.dryRun, counts);
}
