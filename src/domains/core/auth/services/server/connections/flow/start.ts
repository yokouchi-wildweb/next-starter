// src/domains/core/auth/services/server/connections/flow/start.ts
//
// 提供元の流れの開始(GET /api/auth/connections/[provider]/start?intent=…&redirect_after=…、auth.connectionFlows)。
// 提供元の読み手は route が @/wiring/authBackend の connectionProviderRegistry を渡す(ドメインは wiring を読まない、D16)。
// つながりは提供元ごとに 1 つ(D146): 1 回の許可でその提供元の開いた用途(組の一覧 ../catalog.ts: 設定 enabled・用途の項目が開・提供元の鍵が揃う)を頼む。
// - セッションが無い = login: 開いた用途の全部(用途 login が開いていること。無ければ 404)。本登録はそれを全部付ける(D149)
// - ログイン中 = add: その利用者の、この提供元の身元にまだ無い開いた用途だけ(身元が無ければ全部)。足りない物が無ければ提供元へ行かず戻り先へ
// - intent(セッションの無い login の入口): login(既定、ログインの画面)/ signup(登録の画面の入口)。退会者の身元の扱いだけが分かれる(D124)
// - 要求 = 頼む用途の要求を合わせた物(範囲は和・提供元の値は鍵ごと、catalog の requestOf)。古い開始のクエリ use は読まない
// - state・nonce・PKCE・用途・種類・始めた利用者を cookie に置き、項目の認可の URL を返す(送り出すのは route)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { ConnectionProviderRegistry } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { getAppBaseUrl, sanitizeRedirectPath } from "@/lib/url";

import { connectionCatalogOf } from "../catalogOf";
import { findIdentityOfUser, listGrantsOfIdentity, LOGIN_USE } from "../store";
import { codeChallengeOf, connectionFlowIntentOf, connectionRedirectUri, issueConnectionFlowState } from "./flowState";

export type StartConnectionParams = {
  registry: ConnectionProviderRegistry;
  /** 提供元の項目の名前(URL の [provider]) */
  providerName: string;
  /** 入口(クエリ intent: login | signup、省略・知らない値 = login。ログイン中の add では見ない) */
  intent?: string | null;
  /** ログインの後・足した後に戻るサイト内のパス(クエリ redirect_after。サイトの外・不正は "/") */
  redirectAfter: string | null;
  /** ログイン中の利用者の id(無ければ null) */
  sessionUserId: string | null;
  cookies: ResponseCookies;
};

/** 送り出す先: 提供元の認可の URL、足りない用途が無い時はサイト内の戻り先 */
export type StartConnectionResult = { location: string };

/** その利用者のこの提供元の身元が持つ用途 */
async function heldUsesOf(userId: string, issuer: string): Promise<Set<string>> {
  const identity = await findIdentityOfUser(userId, issuer);
  return new Set(identity ? (await listGrantsOfIdentity(identity.id)).map((grant) => grant.use) : []);
}

/** 開始: 送り出す先を返す。知らない提供元・開いた用途の無い提供元(セッションが無い時は login が閉)は 404 */
export async function startConnection(params: StartConnectionParams): Promise<StartConnectionResult> {
  const provider = params.registry.find(params.providerName);
  if (!provider) throw new DomainError("この提供元はありません", { status: 404 });
  const catalog = connectionCatalogOf(params.registry.list());
  const open = catalog.usesOf(provider.name).map((pair) => pair.use);
  if (open.length === 0) throw new DomainError("この提供元は使えません", { status: 404 });
  if (!params.sessionUserId && !open.includes(LOGIN_USE)) throw new DomainError("この提供元ではログインできません", { status: 404 });

  const held = params.sessionUserId ? await heldUsesOf(params.sessionUserId, provider.issuer) : new Set<string>();
  const uses = open.filter((use) => !held.has(use));
  // 足りない用途が無い: 提供元へ行かず戻り先へ(自分のオリジンは getAppBaseUrl だけ)
  if (uses.length === 0) return { location: new URL(sanitizeRedirectPath(params.redirectAfter), getAppBaseUrl()).toString() };

  const flow = issueConnectionFlowState(
    provider.name,
    {
      uses,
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
    catalog.requestOf(provider.name, uses),
  );
  return { location: authorizationUrl };
}
