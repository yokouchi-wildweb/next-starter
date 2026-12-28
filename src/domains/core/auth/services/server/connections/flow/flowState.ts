// src/domains/core/auth/services/server/connections/flow/flowState.ts
//
// 提供元の流れ(GET /api/auth/connections/[provider]/start → 提供元 → /callback)の開始と戻りをつなぐ cookie。開始で作り、戻りで照らして消す。
// - 中身: state(CSRF。認可の URL に載せ、戻りのクエリと照らす)・nonce(ID トークンの nonce)・codeVerifier(PKCE の S256 の元)・
//   uses(1 回の許可で頼む用途の全部、D146)・mode(login = ログイン / add = ログイン中の利用者に用途を足す)・intent(mode login の入口: login = ログインの画面 / signup = 登録の画面、D124)・
//   startUserId(add の時に始めた利用者)・
//   redirectAfter(サイト内のパスに限る)。どれも乱数か開始の時に決めた値で、httpOnly の cookie にだけ置く(画面の JS から読めない)
// - 提供元ごとに cookie を分ける(2 つを並べて始めても互いを消さない)。path は /api/auth/connections/<名前> に絞る
// - sameSite lax: 提供元からの戻り(トップの GET の移動)に cookie が付く

import { createHash, randomBytes } from "node:crypto";

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { isDevelopment } from "@/lib/appEnv";
import { sanitizeRedirectPath } from "@/lib/url";

/** 提供元の画面から戻るまでの猶予(秒) */
export const CONNECTION_FLOW_MAX_AGE_SECONDS = 600;

/** 流れの種類: login = ログイン(セッションが無い時)/ add = ログイン中の利用者に用途を足す */
export type ConnectionFlowMode = "login" | "add";

/**
 * mode login の入口(開始のクエリ intent、省略 = login): 退会者の身元に戻った時だけ分かれる(D124)。
 * login = 断る(account_unavailable)/ signup = 登録の道(値 withdrawn で戻す・断る、同じ users.id)
 */
export const CONNECTION_FLOW_INTENTS = ["login", "signup"] as const;
export type ConnectionFlowIntent = (typeof CONNECTION_FLOW_INTENTS)[number];

/** クエリの値を入口に(知らない値・省略 = login) */
export function connectionFlowIntentOf(value: unknown): ConnectionFlowIntent {
  return value === "signup" ? "signup" : "login";
}

/** 開始と戻りをつなぐ値 */
export type ConnectionFlowState = {
  state: string;
  nonce: string;
  codeVerifier: string;
  /** 1 回の許可で頼む用途(提供元ごとのつながり 1 つ、D146) */
  uses: string[];
  mode: ConnectionFlowMode;
  /** mode login の入口(add は login) */
  intent: ConnectionFlowIntent;
  /** add の時に始めた利用者の id(戻りでもその利用者のセッションであること) */
  startUserId: string | null;
  redirectAfter: string;
};

/** cookie を読む口(NextRequest の cookies と同じ形) */
export type ConnectionFlowCookieReader = {
  get(name: string): { value: string } | undefined;
};

const COOKIE_PREFIX = "auth_connection_";

function cookieNameOf(providerName: string): string {
  return `${COOKIE_PREFIX}${providerName}`;
}

function cookiePathOf(providerName: string): string {
  return `/api/auth/connections/${encodeURIComponent(providerName)}`;
}

const random = () => randomBytes(32).toString("base64url");

/** PKCE の S256: code_challenge = base64url(sha256(code_verifier)) */
export function codeChallengeOf(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

/** 開始: 値を作って応答の cookie に置く。redirectAfter はサイト内のパスでなければ "/" */
export function issueConnectionFlowState(
  providerName: string,
  input: { uses: readonly string[]; mode: ConnectionFlowMode; intent?: ConnectionFlowIntent; startUserId: string | null; redirectAfter: unknown },
  cookies: ResponseCookies,
): ConnectionFlowState {
  const flow: ConnectionFlowState = {
    state: random(),
    nonce: random(),
    codeVerifier: random(),
    uses: [...input.uses],
    mode: input.mode,
    intent: input.mode === "login" ? (input.intent ?? "login") : "login",
    startUserId: input.startUserId,
    redirectAfter: sanitizeRedirectPath(input.redirectAfter),
  };
  cookies.set(cookieNameOf(providerName), Buffer.from(JSON.stringify(flow)).toString("base64url"), {
    httpOnly: true,
    secure: !isDevelopment(),
    sameSite: "lax",
    path: cookiePathOf(providerName),
    maxAge: CONNECTION_FLOW_MAX_AGE_SECONDS,
  });
  return flow;
}

/** 戻り: cookie の値を読み、クエリの state と照らす。無い・壊れた・違うなら null(戻り先は信用しない) */
export function readConnectionFlowState(
  providerName: string,
  queryState: string | null | undefined,
  cookies: ConnectionFlowCookieReader,
): ConnectionFlowState | null {
  const raw = cookies.get(cookieNameOf(providerName))?.value;
  if (!raw || !queryState) return null;
  let parsed: Partial<Record<keyof ConnectionFlowState, unknown>>;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
  const { state, nonce, codeVerifier, uses, mode, intent, startUserId, redirectAfter } = parsed ?? {};
  if (typeof state !== "string" || typeof nonce !== "string" || typeof codeVerifier !== "string") return null;
  if (!Array.isArray(uses) || uses.length === 0 || !uses.every((use) => typeof use === "string")) return null;
  if (mode !== "login" && mode !== "add") return null;
  if (mode === "add" && typeof startUserId !== "string") return null;
  if (state !== queryState) return null;
  return {
    state,
    nonce,
    codeVerifier,
    uses: uses as string[],
    mode,
    intent: mode === "login" ? connectionFlowIntentOf(intent) : "login",
    startUserId: mode === "add" ? (startUserId as string) : null,
    redirectAfter: sanitizeRedirectPath(redirectAfter),
  };
}

/** 戻りの後(成功・失敗とも)に cookie を消す */
export function clearConnectionFlowState(providerName: string, cookies: ResponseCookies): void {
  cookies.set(cookieNameOf(providerName), "", { httpOnly: true, path: cookiePathOf(providerName), maxAge: 0 });
}

/** 提供元に渡す戻り先(開始とコードの交換で同じ値)。自分のオリジンは getAppBaseUrl だけ(Host ヘッダからは作らない) */
export function connectionRedirectUri(providerName: string, appBaseUrl: string): string {
  return new URL(`/api/auth/connections/${encodeURIComponent(providerName)}/callback`, appBaseUrl).toString();
}
