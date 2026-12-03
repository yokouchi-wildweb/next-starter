// src/domains/core/auth/services/server/credentials/reconcile.ts
//
// 資格の操作の照合(D58 (1)): ②と③の間で止まった意図(STALE_INTENT_MINUTES より古い pending)を、提供元と DB を見比べて閉じる。
// 呼ぶのは cron auth-intent-reconcile(src/app/api/cron/auth-intent-reconcile/、締切つきの束 runBudgetedBatches)。DB が正:
// - create_account: その account_id を持つ users の行が在る → done | 無い → 提供元のアカウントを消して compensated
//   (account_id が無い = id を足す前に止まった → 目標のメールで提供元を引き、行の無いアカウントを消す)
// - set_login_email / set_login_phone: 提供元をその利用者の DB の値にする(「この値にする」)→ done
// - set_password: DB に見比べる値が無い(提供元のパスワードは提供元だけが持つ)→ failed(stale)
// 1 件の失敗は記録して次へ(意図は pending のまま、次の回にまた拾う)

import { findByProviderUid } from "@/domains/core/user/services/server/finders/findByProviderUid";
import { findProviderAccount } from "@/domains/core/user/services/server/finders/findProviderAccount";
import type { UserProviderType } from "@/domains/core/user/types";
import type { AuthOperations } from "@/lib/authBackend/server";
import { createDeadline, runBudgetedBatches } from "@/lib/cron";

import { getAuthOperations } from "../authPort";
import type { AuthIntentRow } from "../../../entities/authIntent/model";
import { describeIntentError, intentStore, type IntentStore } from "./intentStore";

/** pending のまま照合の対象になるまでの分 */
export const STALE_INTENT_MINUTES = 15;
/** 1 回の実行の締切(cron の 300 秒に余裕を残す) */
const BUDGET_MS = 240_000;
/** 1 束の件数 */
const PAGE_SIZE = 50;

export type ReconcileDeps = {
  store: IntentStore;
  operations: () => AuthOperations;
  /** account_id を持つ行が在るか(provider_type は意図の物) */
  hasUserRow: (providerType: string, accountId: string) => Promise<boolean>;
  /** 利用者の今のログインの名前(メール・電話)。行が無ければ null */
  loginValues: (userId: string) => Promise<{ email: string | null; phoneNumber: string | null } | null>;
  now?: () => Date;
};

export type ReconcileResult = { processed: number; closed: number; errors: number; budgetExhausted: boolean };

/** 1 件を閉じる(閉じたら true) */
async function reconcileOne(intent: AuthIntentRow, deps: ReconcileDeps): Promise<boolean> {
  const operations = deps.operations();
  switch (intent.operation) {
    case "create_account": {
      let accountId = intent.account_id;
      if (!accountId && intent.target) {
        accountId = (await operations.findAccountByEmail(intent.target))?.accountId ?? null;
      }
      if (accountId && (await deps.hasUserRow(intent.provider_type, accountId))) {
        await deps.store.close(intent.id, "done");
        return true;
      }
      if (accountId) await operations.deleteAccount(accountId);
      await deps.store.close(intent.id, "compensated", { error: "reconciled: no user row" });
      return true;
    }
    case "set_login_email":
    case "set_login_phone": {
      const values = intent.user_id ? await deps.loginValues(intent.user_id) : null;
      if (!values || !intent.account_id) {
        await deps.store.close(intent.id, "failed", { error: "reconciled: no user row" });
        return true;
      }
      if (intent.operation === "set_login_email") {
        if (values.email) await operations.updateAccount(intent.account_id, { email: values.email });
      } else {
        await operations.updateAccount(intent.account_id, { phoneNumber: values.phoneNumber });
      }
      await deps.store.close(intent.id, "done", { error: "reconciled: provider set to the DB value" });
      return true;
    }
    case "set_password":
    default:
      await deps.store.close(intent.id, "failed", { error: "reconciled: stale (nothing to match in the DB)" });
      return true;
  }
}

/** 古い pending の意図を締切まで照合する */
export async function reconcileStaleIntents(deps: ReconcileDeps, options: { budgetMs?: number } = {}): Promise<ReconcileResult> {
  const now = deps.now?.() ?? new Date();
  const before = new Date(now.getTime() - STALE_INTENT_MINUTES * 60_000);
  let closed = 0;
  let errors = 0;
  const result = await runBudgetedBatches<AuthIntentRow, { createdAt: Date; id: string }>({
    // 締切は実の時計で(now は古さの線を決めるだけ)
    deadline: createDeadline(options.budgetMs ?? BUDGET_MS),
    fetchNext: async (cursor) => {
      const items = await deps.store.listStale(before, PAGE_SIZE, cursor);
      const last = items.at(-1);
      return last ? { items, cursor: { createdAt: last.created_at, id: last.id }, done: items.length < PAGE_SIZE } : null;
    },
    processChunk: async (items) => {
      for (const intent of items) {
        try {
          if (await reconcileOne(intent, deps)) closed += 1;
        } catch (error) {
          errors += 1;
          console.error(
            JSON.stringify({ level: "error", scope: "auth", op: "reconcileIntent", intentId: intent.id, error: describeIntentError(error) }),
          );
        }
      }
    },
  });
  return { processed: result.processed, closed, errors, budgetExhausted: result.budgetExhausted };
}

/** 本物の束で照合する(cron のタスクが呼ぶ) */
export function runIntentReconcile(): Promise<ReconcileResult> {
  return reconcileStaleIntents({
    store: intentStore,
    operations: () => getAuthOperations(),
    hasUserRow: async (providerType, accountId) =>
      (await findByProviderUid([providerType as UserProviderType], accountId)) !== null,
    loginValues: async (userId) => {
      const account = await findProviderAccount(userId);
      return account ? { email: account.email ?? null, phoneNumber: account.phoneNumber ?? null } : null;
    },
  });
}
