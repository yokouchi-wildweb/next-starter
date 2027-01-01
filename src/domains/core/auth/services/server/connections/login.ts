// src/domains/core/auth/services/server/connections/login.ts
//
// 提供元の項目でのログイン(流れの mode login、auth.connectionFlows)。戻り(./flow/complete.ts)が呼ぶ。
// 順: 項目の verify(1 回の許可で頼んだ用途 = その提供元の開いた用途の全部、D146)→ 身元の発行元が項目の issuer と同じか →
//   身元の表 auth_identities で (issuer, subject) を引く →
//   - 本登録済みの利用者: bindVerifiedIdentity(login の許可が無ければ no_login_grant、D54 (5) D100)→ 頼んだ用途の足りない分を足す
//     (../addUse.ts の 1 つの取引: 最後の認証の時刻・情報の入れ物・鍵・新しい許可の granted。1 人の上限で足せない用途は記録してログインは進める)→
//     establishSession
//   - 管理者が削除した(論理削除の)利用者: email_unavailable(D122、戻さない・作り直さない)
//   - 退会者: 入口(開始の intent)で分かれる(D124)。login = account_unavailable(券もセッションも出さない)/ signup = 登録の道(値 withdrawn で戻す・断る)
//   - 居ない・古い仮の行(と signup の入口の退会者): 利用者を作らず登録の券を開いて本登録フォームへ(handToSignup、D41 D42 D77。作るのは送信 ../signup/submit.ts)。
//     券は頼んだ用途・許した範囲・鍵(暗号にしたまま)も運び、送信がその用途を全部付ける(D149)
// - 認証時刻: 項目が返さなければコードを交換した時刻(提供元がこのブラウザに今コードを出した = 利用者が今提供元を通った)
// 状態の分岐・署名・cookie は establishSession の物を使い、ここに写さない(D37)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { ConnectionIdentity, ConnectionProvider } from "@/lib/authBackend/points";
import { db } from "@/lib/drizzle";

import { authConfig } from "../../../config";
import { normalizeEmail } from "@/utils/normalizeEmail";
import { bindVerifiedIdentity } from "../identity";
import { LoginGrantMissingError } from "../identity/bindVerifiedIdentity";
import { findIdentityWithUser } from "../identity/findByIdentity";
import { openTicket, setTicketCookie } from "../registrationTicket";
import { establishSession } from "../session/establishSession";
import { resolveSignupTarget } from "../signup/bound";
import { AlreadyRegisteredError } from "../signup/errors";
import { assertWithdrawnMayReturn, EmailUnavailableError, WithdrawnRefusedError } from "../signup/withdrawn";
import type { ConnectionPair } from "./catalog";
import { ConnectionFlowError, REACTIVATE_PATH } from "./flow/errors";
import type { ConnectionFlowIntent } from "./flow/flowState";
import { addConnectionUses } from "./addUse";
import { findIdentity, LOGIN_USE, sealConnectionKeys, touchAuthenticated, writeInfos } from "./store";

export type ConnectionLoginInput = {
  provider: ConnectionProvider;
  /** 1 回の許可で頼んだ用途の組(login を含む。設定で出している物) */
  pairs: readonly ConnectionPair[];
  verified: ConnectionIdentity;
  /** コードを交換した時刻(秒)。項目が認証時刻を返さない時に使う */
  exchangedAt: number;
  redirectAfter: string;
  /** 開始の入口(login = ログインの画面 / signup = 登録の画面。退会者の身元の扱いだけが分かれる、D124) */
  intent: ConnectionFlowIntent;
  responseCookies: ResponseCookies;
  /** 提供元の項目の全部(当たった人の手段の表示名) */
  providers: readonly ConnectionProvider[];
  ip?: string;
};

/** ログインしてセッションを出し、戻り先を返す(新しい身元・退会者・古い仮の行は登録の券を開いて本登録フォームの道を返す)。失敗は ConnectionFlowError か各誤り */
export async function completeConnectionLogin(input: ConnectionLoginInput): Promise<string> {
  const { provider, pairs, verified } = input;
  const pair = pairs.find((item) => item.use === LOGIN_USE);
  if (!pair) throw new ConnectionFlowError("not_available", `${provider.name} × login は使えない`);
  const identityKey = { issuer: verified.issuer, subject: verified.subject };
  const existing = await findIdentityWithUser(identityKey);

  if (existing?.user.deletedAt) throw new ConnectionFlowError("email_unavailable", `管理者が削除した利用者の身元(${provider.name})`);
  if (existing?.user.status === "withdrawn" && input.intent === "login") {
    throw new ConnectionFlowError("account_unavailable", `退会済みの利用者の外部ログインを断った(${provider.name})`);
  }
  if (!existing || existing.user.status === "pending" || existing.user.status === "withdrawn") {
    return handToSignup(input, existing ? existing.user.status : null);
  }

  let bound;
  try {
    bound = await bindVerifiedIdentity({
      accountId: verified.subject,
      email: verified.email,
      authTime: verified.authTime ?? input.exchangedAt,
      issuer: verified.issuer,
      method: "oauth",
    });
  } catch (error) {
    if (error instanceof LoginGrantMissingError) {
      throw new ConnectionFlowError("no_login_grant", `${provider.name} の身元に用途 login の許可が無い`);
    }
    throw error;
  }
  if (!bound) throw new ConnectionFlowError("failed", "身元の利用者を引けない");

  // 頼んだ用途の足りない分を足す(1 回の許可 = 1 つのつながり、D146)。最後の認証の時刻・情報の入れ物・鍵も同じ取引で
  try {
    await addConnectionUses({ userId: existing.user.id, provider, pairs, verified });
  } catch (error) {
    if (!(error instanceof ConnectionFlowError)) throw error;
    // 1 人の上限などで足せない用途があってもログインは進める(足せない物は連携の画面の［連携する］で分かる)
    console.warn(`[connections] ${provider.name} login: could not add the asked uses (${error.code}): ${error.message}`);
    await db.transaction(async (tx) => {
      const identity = await findIdentity(identityKey, tx);
      if (!identity) throw new ConnectionFlowError("failed", "身元の行が無い");
      await touchAuthenticated(identity.id, LOGIN_USE, tx);
      await writeInfos(identity.id, verified.received, pair.info, tx);
    });
  }

  const { requiresReactivation } = await establishSession({ cookies: input.responseCookies, identity: bound, ip: input.ip });
  return requiresReactivation ? REACTIVATE_PATH : input.redirectAfter;
}

/**
 * 新しい身元・登録の入口の退会者・古い仮の行(D41 D42 D77): 利用者は作らず、登録の券を開いて本登録フォームへ送る。
 * - 退会者: 1 か所の判断(refuse = withdrawn)。新しい身元のメールが管理者の削除した利用者のもの = email_unavailable(D122)
 * - 提供元がメールを返さない → email_required(D75: フォームでメールを入れさせない)
 * - メールが本登録済みの利用者のもの → already_registered(クエリ means・provider = 当たった人の手段、D86)。提供元の身元と届いた情報を
 *   登録の券(入口 login)に残して Cookie を置く: ログインした後に POST /api/me/connections/claim-ticket がその身元を結ぶ(D91 (c)、提供元の画面は通り直さない)。
 *   退会者・古い仮の行の身元だった時(D185)は、身元がその行の物のままなので結べない(409 held_by_other)。ログインはできる
 * - 券: 確かめたメール・入口 signup・身元と届いた情報(提供元の表示名は name として、フォームの初期値 D42)・行き先 = 開始の redirect_after
 */
async function handToSignup(input: ConnectionLoginInput, status: string | null): Promise<string> {
  const { provider, verified } = input;
  const identityKey = { issuer: verified.issuer, subject: verified.subject };
  if (status === "withdrawn") {
    try {
      assertWithdrawnMayReturn();
    } catch {
      throw new ConnectionFlowError("withdrawn", `退会済みの利用者の外部ログインを断った(${provider.name})`);
    }
  }
  const email = verified.email ? normalizeEmail(verified.email) : "";
  if (!email) throw new ConnectionFlowError("email_required", `${provider.name} がメールを返さなかった(新規登録に進めない)`);
  const received = verified.displayName ? { ...verified.received, name: verified.displayName } : { ...verified.received };
  // 券の身元: 届いた情報・頼んだ用途・許した範囲・鍵(暗号にしたまま)。送信がその用途を全部付ける(D149)
  const ticketIdentity = {
    issuer: identityKey.issuer,
    subject: identityKey.subject,
    received,
    uses: input.pairs.map((item) => item.use),
    grantedScopes: verified.grantedScopes ? [...verified.grantedScopes] : null,
    keys: sealConnectionKeys(verified.keys),
  };
  try {
    await resolveSignupTarget({ email, identity: identityKey, providers: input.providers, ticketOpenedAt: null });
  } catch (error) {
    if (error instanceof AlreadyRegisteredError) {
      const { token, ticket } = await openTicket({
        email,
        entry: "login",
        identity: ticketIdentity,
        destination: input.redirectAfter,
      });
      setTicketCookie(input.responseCookies, token, ticket.expiresAt);
      const guidance = error.details as { means: string; providers: Array<{ name: string }> };
      const params: Record<string, string> = { means: guidance.means };
      if (guidance.providers[0]) params.provider = guidance.providers[0].name;
      throw new ConnectionFlowError("already_registered", `メールが本登録済みの利用者のもの(${provider.name})`, params);
    }
    if (error instanceof WithdrawnRefusedError) throw new ConnectionFlowError("withdrawn", `退会済みの利用者のメール(${provider.name})`);
    if (error instanceof EmailUnavailableError) throw new ConnectionFlowError("email_unavailable", `管理者が削除した利用者のメール(${provider.name})`);
    throw error;
  }
  const { token, ticket } = await openTicket({
    email,
    entry: "signup",
    identity: ticketIdentity,
    destination: input.redirectAfter,
  });
  setTicketCookie(input.responseCookies, token, ticket.expiresAt);
  return authConfig.signup.afterVerificationPath;
}
