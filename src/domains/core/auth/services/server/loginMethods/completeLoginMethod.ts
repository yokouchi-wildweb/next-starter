// src/domains/core/auth/services/server/loginMethods/completeLoginMethod.ts
//
// 外部ログインの戻り(GET /api/auth/methods/[name]/callback、auth.loginFlow)。項目の一覧は route が渡す(D16)。
// 順: 流れの cookie と state を照らす → 提供元の誤りのクエリ → 項目の verify(コード・nonce・戻り先・PKCE の codeVerifier)→
// 身元の発行元が項目の issuer と同じか(違えば断る)→ findByIdentity → 居ない・pending・withdrawn なら createWithIdentity
// (新規なら同じ TX で身元の節目 linked)→ bindVerifiedIdentity(手段 oauth)→ establishSession。
// - 居ない(新しい身元): 作る前に受け口 externalIdOwners に聞き、別の利用者が持っていれば設定 sameEmailPolicy(guide・ask = 断って
//   持っている利用者でのログインへ案内 linked_account / separate = 作る、元の連携はそのまま)
// - withdrawn: 設定 loginMethodWithdrawn(rejoin = 上流の再登録の規則 / refuse = 断る withdrawn)
// - 表示名: 設定 loginMethodDisplayNames[名前] → 項目の defaultDisplayName → 作り手の既定「ユーザー」
// - 認証時刻: 項目が返さなければ(LINE の verify は返さない)コードを交換した時刻にする。提供元がこのブラウザに今コードを出した =
//   利用者が今提供元を通った、なので失効の境目(sessions_invalidated_at)より後の認証として扱える
// - 戻り先: 休会中は /reactivate、他は開始の redirect_after(既定 "/")。失敗は /login?login_error=<code>(中身はサーバーの記録だけ)
// - 流れの cookie は成功・失敗とも消す
// 状態の分岐・署名・cookie は establishSession の物を使い、ここに写さない(D37)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { AuthCredentialRejectedError, LOCAL_AUTH_ISSUER, type ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { authConfig } from "@/domains/core/auth/config";

import { bindVerifiedIdentity, createWithIdentity, findByIdentity } from "../identity";
import { establishSession } from "../session/establishSession";
import { findExternalIdOwner } from "./externalIdOwner";
import { clearLoginFlowState, readLoginFlowState, type LoginFlowCookieReader } from "./flowState";
import { loginMethodRedirectUri } from "./redirectUri";

/** 失敗の戻り先のクエリ login_error の値 */
export const LOGIN_METHOD_ERROR_CODES = ["invalid_state", "provider_error", "rejected", "forbidden", "withdrawn", "linked_account", "failed"] as const;
export type LoginMethodErrorCode = (typeof LOGIN_METHOD_ERROR_CODES)[number];

/** 失敗のときの戻り先(サイト内のパス) */
export const LOGIN_METHOD_ERROR_PATH = "/login";
/** 休会中の利用者の戻り先 */
export const LOGIN_METHOD_REACTIVATE_PATH = "/reactivate";

export type CompleteLoginMethodParams = {
  /** 項目の読み手(route が @/wiring/authBackend から渡す) */
  registry: ConnectionProviderRegistry;
  /** 項目の名前(URL の [name]) */
  name: string;
  /** 戻りのクエリ(code・state・error) */
  query: URLSearchParams;
  /** 要求の cookie(流れの cookie を読む) */
  requestCookies: LoginFlowCookieReader;
  /** 応答の cookie(セッションを書き、流れの cookie を消す) */
  responseCookies: ResponseCookies;
  /** ログインの記録に残す IP */
  ip?: string;
};

export type CompleteLoginMethodResult = {
  /** 送り出すサイト内のパス */
  redirectTo: string;
  /** 成功なら null */
  error: LoginMethodErrorCode | null;
};

/** 流れの中の誤り(戻り先のコードを持つ) */
class LoginMethodFlowError extends Error {
  constructor(
    readonly code: LoginMethodErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LoginMethodFlowError";
  }
}

function errorCodeOf(error: unknown): LoginMethodErrorCode {
  if (error instanceof LoginMethodFlowError) return error.code;
  if (error instanceof AuthCredentialRejectedError) return "rejected";
  if (error instanceof DomainError) {
    if (error.status === 401) return "rejected";
    if (error.status === 403) return "forbidden";
  }
  return "failed";
}

function errorPathOf(code: LoginMethodErrorCode): string {
  return `${LOGIN_METHOD_ERROR_PATH}?login_error=${code}`;
}

/** 戻り: セッションを出して戻り先を返す。知らない名前は 404 を投げる。他の失敗は戻り先 /login?login_error=<code> で返す */
export async function completeLoginMethod(params: CompleteLoginMethodParams): Promise<CompleteLoginMethodResult> {
  const method = params.registry.find(params.name);
  if (!method) {
    throw new DomainError("このログインの方法はありません", { status: 404 });
  }
  const flow = readLoginFlowState(method.name, params.query.get("state"), params.requestCookies);
  clearLoginFlowState(method.name, params.responseCookies);

  try {
    if (!flow) throw new LoginMethodFlowError("invalid_state", "state と流れの cookie が合わない");
    const providerError = params.query.get("error");
    if (providerError) throw new LoginMethodFlowError("provider_error", `提供元の誤り: ${providerError}`);
    const code = params.query.get("code");
    if (!code) throw new LoginMethodFlowError("provider_error", "認可コードが無い");
    // 自前の身元を名乗る項目は通さない(local の利用者に外部ログインで結ばない)
    if (method.issuer === LOCAL_AUTH_ISSUER) throw new DomainError(`項目 ${method.name} が自前の発行元を名乗っている`, { status: 500 });

    const exchangedAt = Math.floor(Date.now() / 1000);
    const verified = await method.verify({
      code,
      nonce: flow.nonce,
      redirectUri: loginMethodRedirectUri(method.name),
      codeVerifier: flow.codeVerifier,
    });
    // 項目は自分の発行元の身元だけを返す(別の発行元の利用者に結ばない)
    if (verified.issuer !== method.issuer) {
      throw new LoginMethodFlowError("rejected", `項目 ${method.name} の身元の発行元 ${verified.issuer} が項目の issuer ${method.issuer} と違う`);
    }

    const identityKey = { issuer: verified.issuer, subject: verified.subject };
    const existing = await findByIdentity(identityKey);
    if (existing?.status === "withdrawn" && authConfig.loginMethodWithdrawn === "refuse") {
      throw new LoginMethodFlowError("withdrawn", `退会済みの利用者の外部ログインを断った(${method.name})`);
    }
    if (!existing && authConfig.sameEmailPolicy !== "separate" && (await findExternalIdOwner(identityKey))) {
      // 別の利用者が連携で持つ外部の id: 作らず、その利用者でのログインへ案内する(ask は今は guide と同じ)
      throw new LoginMethodFlowError("linked_account", `外部の id を別の利用者が持っている(${method.name})`);
    }
    if (!existing || existing.status === "pending" || existing.status === "withdrawn") {
      // 新規は作る(同じ TX で linked)/ pending は本登録 / withdrawn は上流の再登録の規則
      const displayName = authConfig.loginMethodDisplayNames[method.name] ?? method.defaultDisplayName ?? null;
      await createWithIdentity({ identity: identityKey, displayName, ip: params.ip });
    }

    const bound = await bindVerifiedIdentity({
      accountId: verified.subject,
      email: verified.email,
      phoneNumber: null,
      authTime: verified.authTime ?? exchangedAt,
      issuer: verified.issuer,
      method: "oauth",
    });
    if (!bound) throw new LoginMethodFlowError("failed", "作った利用者を身元で引けない");

    const { requiresReactivation } = await establishSession({ cookies: params.responseCookies, identity: bound, ip: params.ip });
    return { redirectTo: requiresReactivation ? LOGIN_METHOD_REACTIVATE_PATH : flow.redirectAfter, error: null };
  } catch (error) {
    const code = errorCodeOf(error);
    console.error(`[loginMethods] ${method.name} callback failed (${code})`, error);
    return { redirectTo: errorPathOf(code), error: code };
  }
}
