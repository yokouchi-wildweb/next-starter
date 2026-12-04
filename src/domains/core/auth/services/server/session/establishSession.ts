// src/domains/core/auth/services/server/session/establishSession.ts
//
// セッションを出す公開の口と、その部品 2 つ。新しい認証手段(fork の LINE ログインなど)の route は establishSession だけを呼ぶ
// (状態の分岐・SessionUser・署名・cookie を写さない。写しは D37 で禁止)。
//
// - establishSession: 受けるのは BoundIdentity だけ(../identity: 照合した資格を結んだ bindVerifiedIdentity か、システムが信頼する
//   trustSystemIdentity。失効の境目の比べを飛ばした利用者ではセッションを出せない、D13)。
//   状態の分岐 → 最終ログインの更新(ip・ログインの記録)→ SessionUser → 署名 → cookie の順。
//   cookie は分岐を通った後でしか出ないので、守りを迂回できない
// - assertSessionStatus: 状態の分岐(上流の既定)。security_locked・pending は 403、withdrawn は 403 account_unavailable(D124)、inactive は復帰の印
//   (退会者が戻るのは登録の道だけ。さらに拒否を足すのは fork の呼び手)
// - issueBoundSessionToken: BoundIdentity からトークンを署名する(cookie は書かない。route が自分で cookie を書く上流の道
//   firebaseSession・registration・localLogin・demoLogin が使う。状態の分岐・最終ログインは呼び手が持つ)。
//   署名の部品 issueSessionToken を呼ぶのはここと出し直しの refreshSession(./token.ts)だけ
// 詳細: src/domains/core/auth/Internals.md「セッション」

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { SessionUser } from "@/domains/core/auth/entities/session";
import { userService } from "@/domains/core/user/services/server/userService";
import { DomainError } from "@/lib/errors";

import { isBoundIdentity, type BoundIdentity } from "../identity";

import { issueSessionCookie } from "./issueSessionCookie";
import { assertSessionStatus, issueSessionToken, type IssuedSessionToken } from "./sessionToken";

export { assertSessionStatus, type IssuedSessionToken, type SessionSubject } from "./sessionToken";

export type EstablishSessionParams = {
  /** 応答の cookie(NextResponse の response.cookies) */
  cookies: ResponseCookies;
  /**
   * 確かめた身元に結んだ利用者と運ぶ値(必須)。bindVerifiedIdentity(口 auth で照合した資格)か trustSystemIdentity(デモ)の戻り値だけ。
   * 形を真似た物は 500 で断る
   */
  identity: BoundIdentity;
  /** ログインの記録(users.metadata.loginHistory・user_login_events)に残す IP */
  ip?: string;
};

export type EstablishSessionResult = {
  sessionUser: SessionUser;
  /** inactive(休会中)。セッションは出ている。画面は復帰の手続きへ */
  requiresReactivation: boolean;
  expiresAt: Date;
};

/** 作り手(bindVerifiedIdentity・trustSystemIdentity)を通らない物は出さない(プログラムの誤り。失効の境目の比べを飛ばさない) */
function assertBound(identity: unknown): asserts identity is BoundIdentity {
  if (!isBoundIdentity(identity)) {
    throw new DomainError("セッションを出せません", { status: 500 });
  }
}

/**
 * BoundIdentity からトークンを署名する(cookie は書かない。書くのは呼び手の route)。状態の分岐と最終ログインの更新はしない
 * (呼び手の流れが持つ: firebaseSession は assertSessionStatus、localLogin は自分の失敗の記録つきの分岐)。
 * maxAge の既定: isDemo ならデモの短い時間、他は通常
 */
export async function issueBoundSessionToken(
  identity: BoundIdentity,
  options: { maxAge?: number } = {},
): Promise<IssuedSessionToken> {
  assertBound(identity);
  return issueSessionToken(identity.user, identity.carried, options);
}

/**
 * 状態を確かめてからセッションを出す(新しい認証手段の route の入口)。
 * 拒否(403)なら何も書かない(最終ログインも cookie も)。
 */
export async function establishSession(params: EstablishSessionParams): Promise<EstablishSessionResult> {
  assertBound(params.identity);
  const { user } = params.identity;
  const { requiresReactivation } = assertSessionStatus(user);
  await userService.updateLastAuthenticated(user.id, { ip: params.ip });
  const issued = await issueBoundSessionToken(params.identity);
  issueSessionCookie({
    cookies: params.cookies,
    token: issued.token,
    expiresAt: issued.expiresAt,
    maxAge: issued.maxAge,
  });
  return { sessionUser: issued.sessionUser, requiresReactivation, expiresAt: issued.expiresAt };
}
