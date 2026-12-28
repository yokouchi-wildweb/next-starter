// src/domains/core/auth/services/server/connections/flow/complete.ts
//
// 提供元の流れの戻り(GET /api/auth/connections/[provider]/callback、auth.connectionFlows)。提供元の読み手は route が渡す(D16)。
// 順: 流れの cookie と state を照らす(成功・失敗とも消す)→ 提供元の誤りのクエリ → 頼んだ用途の組が今も使えるか(閉じた用途は落とす、
//   全部無ければ断る)→ 種類 add なら今のセッションが始めた利用者のままか → 項目の verify(コード・nonce・戻り先・PKCE の codeVerifier・頼んだ用途)→
//   身元の発行元が項目の issuer と同じか(違えば断る、自前の発行元を名乗る項目は 500)→
//   login = ../login.ts(身元の在る利用者はセッションを出し足りない用途を足す / 新しい身元・退会者は登録の券を開いて本登録フォームへ)/
//   add = ../addUse.ts(頼んだ用途の許可を全部足す)
// 戻り先: 成功 = 開始の redirect_after(休会中のログインは /reactivate)。失敗は login = /login?login_error=<code>、
// add = redirect_after?connection_error=<code>(中身はサーバーの記録だけ)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { AuthCredentialRejectedError, LOCAL_AUTH_ISSUER, type ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { getAppBaseUrl } from "@/lib/url";

import { addConnectionUses } from "../addUse";
import { connectionCatalogOf } from "../catalogOf";
import { AuthSwitchPendingError } from "../../identity/switchGate";
import { WithdrawnRefusedError } from "../../signup/withdrawn";
import { completeConnectionLogin } from "../login";
import {
  CONNECTION_ERROR_CODES,
  ConnectionFlowError,
  connectionErrorPath,
  LOGIN_ERROR_CODES,
  loginErrorPath,
  type ConnectionErrorCode,
  type LoginErrorCode,
} from "./errors";
import { clearConnectionFlowState, connectionRedirectUri, readConnectionFlowState, type ConnectionFlowCookieReader } from "./flowState";

export type CompleteConnectionParams = {
  registry: ConnectionProviderRegistry;
  /** 提供元の項目の名前(URL の [provider]) */
  providerName: string;
  /** 戻りのクエリ(code・state・error) */
  query: URLSearchParams;
  requestCookies: ConnectionFlowCookieReader;
  /** 応答の cookie(セッションを書き、流れの cookie を消す) */
  responseCookies: ResponseCookies;
  /** 今のセッションの利用者の id(無ければ null) */
  sessionUserId: string | null;
  ip?: string;
};

export type CompleteConnectionResult = {
  /** 送り出すサイト内のパス */
  redirectTo: string;
  /** 成功なら null */
  error: LoginErrorCode | ConnectionErrorCode | null;
};

function errorCodeOf(error: unknown): LoginErrorCode | ConnectionErrorCode {
  if (error instanceof ConnectionFlowError) return error.code;
  if (error instanceof WithdrawnRefusedError) return "withdrawn";
  if (error instanceof AuthSwitchPendingError) return "auth_switch_pending";
  if (error instanceof AuthCredentialRejectedError) return "rejected";
  if (error instanceof DomainError) {
    if (error.status === 401) return "rejected";
    if (error.status === 403) return "forbidden";
  }
  return "failed";
}

/**
 * 失敗の理由の連なり(error.cause を 5 段まで): "<名前>: <文> <- <名前>: <文> …"。文は拒んだ理由・状態・提供元の誤りのコードで、
 * トークン・秘密・認可コードは載せない(提供元の項目と lib が原因にそれらを書かない)
 */
function reasonChainOf(error: unknown): string {
  const parts: string[] = [];
  for (let current: unknown = error, depth = 0; current && depth < 5; current = (current as { cause?: unknown }).cause, depth++) {
    parts.push(current instanceof Error ? `${current.name}: ${current.message}` : String(current));
  }
  return parts.join(" <- ");
}

/** 戻り: ログインならセッションを出し、足すなら許可を書いて戻り先を返す。知らない提供元は 404 を投げる。ほかの失敗は戻り先のクエリで返す */
export async function completeConnection(params: CompleteConnectionParams): Promise<CompleteConnectionResult> {
  const provider = params.registry.find(params.providerName);
  if (!provider) throw new DomainError("この提供元はありません", { status: 404 });
  const flow = readConnectionFlowState(provider.name, params.query.get("state"), params.requestCookies);
  clearConnectionFlowState(provider.name, params.responseCookies);
  const mode = flow?.mode ?? "login";

  try {
    if (!flow) throw new ConnectionFlowError("invalid_state", "state と流れの cookie が合わない");
    const providerError = params.query.get("error");
    if (providerError) throw new ConnectionFlowError("provider_error", `提供元の誤り: ${providerError}`);
    const code = params.query.get("code");
    if (!code) throw new ConnectionFlowError("provider_error", "認可コードが無い");
    // 自前の身元を名乗る項目は通さない(local の利用者に外部の身元で結ばない)
    if (provider.issuer === LOCAL_AUTH_ISSUER) throw new DomainError(`項目 ${provider.name} が自前の発行元を名乗っている`, { status: 500 });
    const catalog = connectionCatalogOf(params.registry.list());
    const pairs = flow.uses.map((use) => catalog.find(provider.name, use)).filter((pair) => pair !== null);
    if (pairs.length === 0) throw new ConnectionFlowError("not_available", `${provider.name} × ${flow.uses.join(",")} は使えない`);
    if (flow.mode === "add" && params.sessionUserId !== flow.startUserId) {
      throw new ConnectionFlowError("invalid_state", "始めた利用者と今のセッションの利用者が違う");
    }

    const exchangedAt = Math.floor(Date.now() / 1000);
    const verified = await provider.verify({
      code,
      nonce: flow.nonce,
      redirectUri: connectionRedirectUri(provider.name, getAppBaseUrl()),
      codeVerifier: flow.codeVerifier,
      uses: flow.uses,
    });
    // 項目は自分の発行元の身元だけを返す(別の発行元の利用者に結ばない)
    if (verified.issuer !== provider.issuer) {
      throw new ConnectionFlowError("rejected", `項目 ${provider.name} の身元の発行元 ${verified.issuer} が項目の issuer ${provider.issuer} と違う`);
    }

    if (flow.mode === "login") {
      const redirectTo = await completeConnectionLogin({
        provider,
        pairs,
        verified,
        exchangedAt,
        redirectAfter: flow.redirectAfter,
        intent: flow.intent,
        responseCookies: params.responseCookies,
        providers: params.registry.list(),
        ip: params.ip,
      });
      return { redirectTo, error: null };
    }
    await addConnectionUses({ userId: flow.startUserId as string, provider, pairs, verified });
    return { redirectTo: flow.redirectAfter, error: null };
  } catch (error) {
    const code = errorCodeOf(error);
    // 断った理由を 1 行で(原因の連なり)。想定外の失敗(failed)だけ誤りの全体(stack)も出す
    const line = `[connections] ${provider.name} callback failed (${mode}, ${code}): ${reasonChainOf(error)}`;
    if (code === "failed") console.error(line, error);
    else console.error(line);
    // 流れの種類に無いコードは failed にする(画面は自分の種類のコードだけを文にする)
    if (mode === "login" || !flow) {
      const loginCode: LoginErrorCode = (LOGIN_ERROR_CODES as readonly string[]).includes(code) ? (code as LoginErrorCode) : "failed";
      const params = error instanceof ConnectionFlowError ? error.params : {};
      return { redirectTo: loginErrorPath(loginCode, params, flow?.redirectAfter), error: loginCode };
    }
    const addCode: ConnectionErrorCode = (CONNECTION_ERROR_CODES as readonly string[]).includes(code) ? (code as ConnectionErrorCode) : "failed";
    return { redirectTo: connectionErrorPath(flow.redirectAfter, addCode), error: addCode };
  }
}
