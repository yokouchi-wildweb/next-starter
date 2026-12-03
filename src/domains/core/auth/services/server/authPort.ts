// src/domains/core/auth/services/server/authPort.ts
//
// サーバーのサービスが提供元(口 auth)の操作を得るただ 1 つの所: 選んだ実装に users の local の store を束ねる。
// Firebase Admin を直に呼ばない(例外: カスタムトークン createFirebaseToken / localLogin は口の外)

import { getAuthAdapter, type AuthOperations } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { isBackendNotConfiguredError } from "@/lib/errors";

// 節目の tx の段の印は末端のファイルから読む(節目の一覧の生成物 → auth の項目 → ここ、の輪を作らない)
import { currentLifecycleTxStage, ProviderCallInLifecycleTxError } from "@/domains/core/user/services/server/lifecycle/txStage";

import { createCredentialStore } from "./credentialStore";

/**
 * 口 auth の操作(tx を渡せば local の store はその中で読み書きする)。
 * 利用者の節目の tx の段の中では投げる(ProviderCallInLifecycleTxError): 提供元を取引の中で呼ばない、外への副作用は送り箱(D58 (4))
 */
export function getAuthOperations(tx?: DbTransaction): AuthOperations {
  const stage = currentLifecycleTxStage();
  if (stage) throw new ProviderCallInLifecycleTxError(stage);
  return getAuthAdapter().bind(createCredentialStore(tx));
}

/**
 * 選んだ実装のアカウントの身元の発行元(Firebase = securetoken の iss、自前 = "local")。提供元を呼ばない(字面を返すだけ)ので
 * 利用者の節目の tx の段の中でも読める。未設定(Firebase の projectId が無い等)は null
 */
export function selectedAccountIssuer(): string | null {
  try {
    return getAuthAdapter().bind(createCredentialStore()).accountIssuer();
  } catch (error) {
    if (isBackendNotConfiguredError(error)) return null;
    throw error;
  }
}

/**
 * 提供元の誤りを今までの DomainError に写す catch で、未設定(BackendNotConfiguredError の子)だけは素通しする。
 * 今まで getServerAuth() は try の外で呼ばれ、未設定は写さずに投げていた(routeFactory が backend_not_configured に写す)。
 * 口の操作は提供元を呼ぶ時に未設定を投げるので、try の中に入った分をここで戻す
 */
export function rethrowIfNotConfigured(error: unknown): void {
  if (isBackendNotConfiguredError(error)) throw error;
}
