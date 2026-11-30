// src/domains/core/auth/plugs/userLifecycle/providerAccount.ts
// 提供元(口 auth)が持つアカウントを users の行に合わせる。対象は提供元がアカウントを持つ行だけ:
// local(自前の資格、アプリが持つ)と custom(ゲスト・シードのデモ利用者 "demo-user-…"。提供元にその uid のアカウントは無い。
// Storage の custom token の uid は users.id で providerUid ではない)は飛ばす
// - attributesChanged: メール(providerType email で値がある時)・電話番号(null = 外す。phone のリンクも外れる)を提供元へ
// - hardDeleting: 物理削除の直前に提供元のアカウントを消す(在らなくても成功)
// tx の段で同期に呼ぶ(D10。送り箱 outbox に積むのは計画書 03)。行は TX の中で読む(書いたばかりのメール・電話番号)。
// 提供元の誤りは今までの DomainError に写して投げる(required: TX ごと戻り、同じ応答になる)。未設定は写さず素通し

import { getAuthOperations, rethrowIfNotConfigured } from "@/domains/core/auth/services/server/authPort";
// user の集約 userService は読まない: 節目の生成リスト経由で auth ↔ user の値の輪になる(末端のモジュールから読む)
import { findProviderAccount } from "@/domains/core/user/services/server/finders/findProviderAccount";
import type { UserLifecycleItem } from "@/domains/core/user/types";
import { AuthAccountExistsError } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

type Field = "email" | "phoneNumber";

/** 提供元がアカウントを持たない providerType(自前の資格・デモ利用者) */
const NOT_PROVIDER_HELD: ReadonlySet<string> = new Set(["local", "custom"]);

const isProviderHeld = (providerType: string) => !NOT_PROVIDER_HELD.has(providerType);

/** 欄ごとの今までの文(ぶつかり 409 / ほか 500) */
const MESSAGES: Record<Field, { conflict: string; failed: string }> = {
  email: { conflict: "同じメールアドレスのユーザーが既に存在します", failed: "メールアドレスの更新に失敗しました" },
  phoneNumber: { conflict: "同じ電話番号のユーザーが既に存在します", failed: "電話番号の更新に失敗しました" },
};

async function syncField(tx: DbTransaction, accountId: string, field: Field, value: string | null): Promise<void> {
  try {
    await getAuthOperations(tx).updateAccount(accountId, field === "email" ? { email: value as string } : { phoneNumber: value });
  } catch (error) {
    rethrowIfNotConfigured(error);
    if (error instanceof AuthAccountExistsError) {
      throw new DomainError(MESSAGES[field].conflict, { status: 409 });
    }
    throw new DomainError(MESSAGES[field].failed, { status: 500 });
  }
}

export const item: UserLifecycleItem = {
  required: true,
  attributesChanged: {
    tx: async (event, tx) => {
      if (!event.changed.includes("email") && !event.changed.includes("phoneNumber")) return;
      const account = await findProviderAccount(event.userId, tx);
      if (!account || !isProviderHeld(account.providerType)) return;
      if (event.changed.includes("email") && account.providerType === "email" && account.email) {
        await syncField(tx, account.providerUid, "email", account.email);
      }
      if (event.changed.includes("phoneNumber")) {
        await syncField(tx, account.providerUid, "phoneNumber", account.phoneNumber ?? null);
      }
    },
  },
  hardDeleting: {
    tx: async (event, tx) => {
      const account = await findProviderAccount(event.userId, tx);
      if (!account || !isProviderHeld(account.providerType) || !account.providerUid) return;
      await getAuthOperations(tx).deleteAccount(account.providerUid);
    },
  },
};
