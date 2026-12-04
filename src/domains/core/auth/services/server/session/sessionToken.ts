// src/domains/core/auth/services/server/session/sessionToken.ts
//
// セッションの部品 2 つ(公開の口 establishSession と上流の 5 か所が使う。userService を読まない = token.ts からも循環なしで使える)。
// - assertSessionStatus: 状態の分岐(上流の既定)
// - issueSessionToken: SessionUser の組み立てと署名(cookie は書かない)
// 詳細: ./establishSession.ts、src/domains/core/auth/Internals.md「セッション」

import { gate } from "@/featureGate";
import { demoConfig } from "@/domains/core/demo/config";
import { SessionUserSchema, carriedToClaims, type SessionCarried, type SessionUser } from "@/domains/core/auth/entities/session";
import type { VerifiedCredential } from "@/lib/authBackend/server";
import { DomainError } from "@/lib/errors";
import { SESSION_DEFAULT_MAX_AGE_SECONDS, signUserToken } from "@/lib/jwt";
import { AccountUnavailableError } from "../signup/withdrawn";

/** セッションを出す利用者(DB の現在値の行。古いトークンのクレームから組み立てない) */
export type SessionSubject = {
  id: string;
  role: string;
  status: string;
  isDemo: boolean;
  name: string | null;
};

/** 署名したセッション(route が cookie を書くときの値) */
export type IssuedSessionToken = {
  sessionUser: SessionUser;
  /** トークンが運ぶ値(署名したクレーム auth_time / amr / idn の元) */
  carried: SessionCarried;
  token: string;
  expiresAt: Date;
  maxAge: number;
};

/** 口 auth で照合した資格から運ぶ値を作る(時刻・手段・身元 = その資格の発行者 iss と id。資格が時刻を持たなければ照合した今) */
export function carriedOfVerifiedCredential(verified: VerifiedCredential, nowSeconds: number = Math.floor(Date.now() / 1000)): SessionCarried {
  return {
    authTime: verified.authTime ?? nowSeconds,
    methods: verified.method ? [verified.method] : [],
    identity: { issuer: verified.issuer, subject: verified.accountId },
  };
}

/**
 * 状態の分岐(上流の既定)。許可なら inactive のときだけ requiresReactivation: true(セッションは出し、復帰の画面へ)。
 * suspended・banned はセッションを出し、画面側で /restricted へ。
 */
export function assertSessionStatus(user: Pick<SessionSubject, "status">): { requiresReactivation: boolean } {
  // security_locked はログイン自体をブロックする(不正試行対策)
  if (user.status === "security_locked") {
    throw new DomainError("アカウントがロックされています。", { status: 403 });
  }
  // 退会者のログインは断る(D124: 403 account_unavailable、文言 authConfig.login.texts.accountUnavailable。戻るのは登録の道だけ)
  if (user.status === "withdrawn") throw new AccountUnavailableError();
  // pending は利用不可
  if (user.status === "pending") {
    throw new DomainError("このアカウントは利用できません", { status: 403 });
  }
  return { requiresReactivation: user.status === "inactive" };
}

/**
 * デモ利用者のセッションの長さ(秒): デモのログインの機能 demoLogin が開なら demo の設定 session.maxAgeSeconds、閉なら通常の長さ
 * (閉ならデモ利用者は新しく作られない。設定の議会 D112・L1.47)
 */
export function demoSessionMaxAgeSeconds(): number {
  return gate.enabled("demoLogin") ? demoConfig.session.maxAgeSeconds : SESSION_DEFAULT_MAX_AGE_SECONDS;
}

/**
 * SessionUser を組み立ててトークンを署名する。cookie は書かない(書くのは呼び手 = route か establishSession)。
 * carried = その道が確かめた事実(認証した時刻・手段・身元)。クレーム auth_time / amr / idn として運ぶ
 * (時刻・手段は必須、身元の無い道 = デモは idn を書かない。src/domains/core/auth/Internals.md「セッションのクレーム」)。
 * maxAge の既定: isDemo ならデモの短い時間(demoSessionMaxAgeSeconds)、他は通常
 */
export async function issueSessionToken(
  user: SessionSubject,
  carried: SessionCarried,
  options: { maxAge?: number } = {},
): Promise<IssuedSessionToken> {
  const sessionUser = SessionUserSchema.parse({
    userId: user.id,
    role: user.role,
    status: user.status,
    isDemo: user.isDemo,
    name: user.name,
  });
  const maxAge =
    options.maxAge ??
    (sessionUser.isDemo ? demoSessionMaxAgeSeconds() : SESSION_DEFAULT_MAX_AGE_SECONDS);
  const { token, expiresAt } = await signUserToken({
    subject: sessionUser.userId,
    claims: {
      role: sessionUser.role,
      status: sessionUser.status,
      isDemo: sessionUser.isDemo,
      name: sessionUser.name,
      ...carriedToClaims(carried),
    },
    options: { maxAge },
  });
  return { sessionUser, carried, token, expiresAt, maxAge };
}
