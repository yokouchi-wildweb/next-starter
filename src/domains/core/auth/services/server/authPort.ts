// src/domains/core/auth/services/server/authPort.ts
//
// サーバーのサービスが提供元(口 auth)の操作を得るただ 1 つの所: 選んだ実装に users の local の store を束ねる。
// Firebase Admin を直に呼ばない(例外: カスタムトークン createFirebaseToken / localLogin は口の外)

import { getAuthAdapter, type AuthOperations } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { isBackendNotConfiguredError } from "@/lib/errors";
import { currentSceneTxStage } from "@/lib/scenes/server";

import { createCredentialStore } from "./credentialStore";

/** 場面の tx の段で提供元の口を得ようとした誤り(プログラムの誤り: 外への副作用は enqueueOutbox(tx, …) で積む) */
export class ProviderCallInSceneTxError extends Error {
  constructor(label: string) {
    super(
      `auth: 場面の tx の段(${label})で提供元の口(getAuthOperations)を呼んだ。` +
        "tx の段では提供元を呼ばず、外への副作用は送り箱に積む(enqueueOutbox(tx, …)、札 items/lib/scenes.md tx_stage_writes)",
    );
    this.name = "ProviderCallInSceneTxError";
  }
}

/**
 * 口 auth の操作(tx を渡せば local の store はその中で読み書きする)。
 * どの場面(利用者の節目も)の tx の段の中でも投げる(ProviderCallInSceneTxError): 提供元を取引の中で呼ばない、外への副作用は送り箱
 */
export function getAuthOperations(tx?: DbTransaction): AuthOperations {
  const stage = currentSceneTxStage();
  if (stage) throw new ProviderCallInSceneTxError(stage);
  return getAuthAdapter().bind(createCredentialStore(tx));
}

/**
 * 選んだ実装のアカウントの身元の発行元(Firebase = securetoken の iss、自前 = "local")。提供元を呼ばない(字面を返すだけ)ので
 * 場面の tx の段の中でも読める。未設定(Firebase の projectId が無い等)は null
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
