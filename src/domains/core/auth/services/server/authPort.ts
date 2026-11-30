// src/domains/core/auth/services/server/authPort.ts
//
// サーバーのサービスが提供元(口 auth)の操作を得るただ 1 つの所: 選んだ実装に users の local の store を束ねる。
// Firebase Admin を直に呼ばない(例外: カスタムトークン createFirebaseToken / localLogin は口の外)

import { getAuthAdapter, type AuthOperations } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { isBackendNotConfiguredError } from "@/lib/errors";

import { createCredentialStore } from "./credentialStore";

/** 口 auth の操作(tx を渡せば local の store はその中で読み書きする) */
export function getAuthOperations(tx?: DbTransaction): AuthOperations {
  return getAuthAdapter().bind(createCredentialStore(tx));
}

/**
 * 提供元の誤りを今までの DomainError に写す catch で、未設定(BackendNotConfiguredError の子)だけは素通しする。
 * 今まで getServerAuth() は try の外で呼ばれ、未設定は写さずに投げていた(routeFactory が backend_not_configured に写す)。
 * 口の操作は提供元を呼ぶ時に未設定を投げるので、try の中に入った分をここで戻す
 */
export function rethrowIfNotConfigured(error: unknown): void {
  if (isBackendNotConfiguredError(error)) throw error;
}
