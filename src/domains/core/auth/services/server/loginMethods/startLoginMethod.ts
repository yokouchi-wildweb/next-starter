// src/domains/core/auth/services/server/loginMethods/startLoginMethod.ts
//
// 外部ログインの開始(GET /api/auth/methods/[name]/start)。項目の一覧は route が @/wiring/authBackend の connectionProviderRegistry を
// 渡す(ドメインは wiring を読まない、D16)。state・nonce・PKCE の値を cookie に置き、項目の認可の URL を返す(送り出すのは route)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";

import { codeChallengeOf, issueLoginFlowState } from "./flowState";
import { loginMethodRedirectUri } from "./redirectUri";

export type StartLoginMethodParams = {
  /** 項目の読み手(route が @/wiring/authBackend から渡す) */
  registry: ConnectionProviderRegistry;
  /** 項目の名前(URL の [name]) */
  name: string;
  /** ログインの後に戻るサイト内のパス(クエリ redirect_after。サイトの外・不正は "/") */
  redirectAfter: string | null;
  /** 応答の cookie(流れの cookie を置く) */
  cookies: ResponseCookies;
};

/** 開始: 認可の URL を返す。知らない名前は 404 */
export async function startLoginMethod(params: StartLoginMethodParams): Promise<{ authorizationUrl: string }> {
  const method = params.registry.find(params.name);
  if (!method) {
    throw new DomainError("このログインの方法はありません", { status: 404 });
  }
  const flow = issueLoginFlowState(method.name, params.redirectAfter, params.cookies);
  const authorizationUrl = await method.start.authorizationUrl(
    flow.state,
    flow.nonce,
    loginMethodRedirectUri(method.name),
    codeChallengeOf(flow.codeVerifier),
  );
  return { authorizationUrl };
}
