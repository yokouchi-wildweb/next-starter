// src/domains/core/auth/services/server/loginMethods/flowState.ts
//
// 外部ログイン(connectionProviders の項目)の開始と戻りをつなぐ cookie。開始で作り、戻りで照らして消す。
// - 中身: state(CSRF。認可の URL に載せ、戻りのクエリと照らす)・nonce(ID トークンの nonce)・codeVerifier(PKCE の S256 の元)・
//   redirectAfter(サイト内のパスに限る)。どれも乱数で作り、httpOnly の cookie にだけ置く(画面の JS から読めない)
// - 方法の名前ごとに cookie を分ける(2 つの方法を並べて始めても互いを消さない)。path は /api/auth/methods/<名前> に絞る
// - sameSite lax: 提供元からの戻り(トップの GET の移動)に cookie が付く

import { createHash, randomBytes } from "node:crypto";

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { isDevelopment } from "@/lib/appEnv";
import { sanitizeRedirectPath } from "@/lib/url";

/** 提供元の画面から戻るまでの猶予(秒) */
export const LOGIN_FLOW_MAX_AGE_SECONDS = 600;

/** 開始と戻りをつなぐ値 */
export type LoginFlowState = {
  state: string;
  nonce: string;
  codeVerifier: string;
  redirectAfter: string;
};

/** cookie を読む口(NextRequest の cookies と同じ形) */
export type LoginFlowCookieReader = {
  get(name: string): { value: string } | undefined;
};

const COOKIE_PREFIX = "auth_login_method_";

function cookieNameOf(methodName: string): string {
  return `${COOKIE_PREFIX}${methodName}`;
}

function cookiePathOf(methodName: string): string {
  return `/api/auth/methods/${encodeURIComponent(methodName)}`;
}

const random = () => randomBytes(32).toString("base64url");

/** PKCE の S256: code_challenge = base64url(sha256(code_verifier)) */
export function codeChallengeOf(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

/** 開始: 値を作って応答の cookie に置く。redirectAfter はサイト内のパスでなければ "/" */
export function issueLoginFlowState(methodName: string, redirectAfter: unknown, cookies: ResponseCookies): LoginFlowState {
  const flow: LoginFlowState = {
    state: random(),
    nonce: random(),
    codeVerifier: random(),
    redirectAfter: sanitizeRedirectPath(redirectAfter),
  };
  cookies.set(cookieNameOf(methodName), Buffer.from(JSON.stringify(flow)).toString("base64url"), {
    httpOnly: true,
    secure: !isDevelopment(),
    sameSite: "lax",
    path: cookiePathOf(methodName),
    maxAge: LOGIN_FLOW_MAX_AGE_SECONDS,
  });
  return flow;
}

/** 戻り: cookie の値を読み、クエリの state と照らす。無い・壊れた・違うなら null(戻り先は信用しない) */
export function readLoginFlowState(
  methodName: string,
  queryState: string | null | undefined,
  cookies: LoginFlowCookieReader,
): LoginFlowState | null {
  const raw = cookies.get(cookieNameOf(methodName))?.value;
  if (!raw || !queryState) return null;
  let parsed: Partial<Record<keyof LoginFlowState, unknown>>;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
  const { state, nonce, codeVerifier, redirectAfter } = parsed ?? {};
  if (typeof state !== "string" || typeof nonce !== "string" || typeof codeVerifier !== "string") return null;
  if (state !== queryState) return null;
  return { state, nonce, codeVerifier, redirectAfter: sanitizeRedirectPath(redirectAfter) };
}

/** 戻りの後(成功・失敗とも)に cookie を消す */
export function clearLoginFlowState(methodName: string, cookies: ResponseCookies): void {
  cookies.set(cookieNameOf(methodName), "", { httpOnly: true, path: cookiePathOf(methodName), maxAge: 0 });
}
