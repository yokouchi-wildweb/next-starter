// src/domains/core/auth/services/server/connections/flow/start.ts
//
// 提供元の流れの開始(GET /api/auth/connections/[provider]/start?use=…&intent=…&redirect_after=…、auth.connectionFlows)。
// 提供元の読み手は route が @/wiring/authBackend の connectionProviderRegistry を渡す(ドメインは wiring を読まない、D16)。
// - 流れの種類: セッションが無い = login(用途は login だけ。ほかの用途は 401)/ ログイン中 = add(その利用者に用途を足す。login も足せる)
// - intent(セッションの無い login の入口): login(既定、ログインの画面)/ signup(登録の画面の入口)。退会者の身元の扱いだけが分かれる(D124)
// - 組(提供元 × 用途)は設定で出していて、提供元・用途の項目が在る物だけ(./../catalog.ts、無ければ 404)
// - state・nonce・PKCE・用途・種類・始めた利用者を cookie に置き、項目の認可の URL(用途の要求で組み立てる)を返す(送り出すのは route)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { getAppBaseUrl } from "@/lib/url";

import { connectionCatalogOf } from "../catalogOf";
import { LOGIN_USE } from "../store";
import { codeChallengeOf, connectionFlowIntentOf, connectionRedirectUri, issueConnectionFlowState } from "./flowState";

export type StartConnectionParams = {
  registry: ConnectionProviderRegistry;
  /** 提供元の項目の名前(URL の [provider]) */
  providerName: string;
  /** 用途(クエリ use、省略 = login) */
  use: string | null;
  /** 入口(クエリ intent: login | signup、省略・知らない値 = login。ログイン中の add では見ない) */
  intent?: string | null;
  /** ログインの後・足した後に戻るサイト内のパス(クエリ redirect_after。サイトの外・不正は "/") */
  redirectAfter: string | null;
  /** ログイン中の利用者の id(無ければ null) */
  sessionUserId: string | null;
  cookies: ResponseCookies;
};

/** 開始: 認可の URL を返す。知らない提供元・使えない組は 404、セッションの無い login 以外は 401 */
export async function startConnection(params: StartConnectionParams): Promise<{ authorizationUrl: string }> {
  const provider = params.registry.find(params.providerName);
  if (!provider) throw new DomainError("この提供元はありません", { status: 404 });
  const use = params.use || LOGIN_USE;
  const pair = connectionCatalogOf(params.registry.list()).find(provider.name, use);
  if (!pair) throw new DomainError("この提供元の用途は使えません", { status: 404 });
  if (!params.sessionUserId && use !== LOGIN_USE) {
    throw new DomainError("ログインしてからつないでください", { status: 401 });
  }

  const flow = issueConnectionFlowState(
    provider.name,
    {
      use,
      mode: params.sessionUserId ? "add" : "login",
      intent: connectionFlowIntentOf(params.intent),
      startUserId: params.sessionUserId,
      redirectAfter: params.redirectAfter,
    },
    params.cookies,
  );
  const authorizationUrl = await provider.start.authorizationUrl(
    flow.state,
    flow.nonce,
    connectionRedirectUri(provider.name, getAppBaseUrl()),
    codeChallengeOf(flow.codeVerifier),
    use,
  );
  return { authorizationUrl };
}
