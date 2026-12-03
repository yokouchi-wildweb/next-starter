// src/domains/core/auth/services/server/connections/login.ts
//
// 提供元の項目でのログイン(流れの mode login、auth.connectionFlows)。戻り(./flow/complete.ts)が呼ぶ。
// 順: 項目の verify(用途 login)→ 身元の発行元が項目の issuer と同じか → 身元の表 auth_identities で (issuer, subject) を引く →
//   - 居る: 退会者は設定 loginMethodWithdrawn(refuse = 断る withdrawn / rejoin = 上流の再登録の規則)。pending・withdrawn は createWithIdentity
//   - 居ない: 発行元と subject から作れる提供元(今は LINE だけ、./../identity/issuerReading.ts の canCreateFromIssuer)なら、
//     別の利用者が連携で持つ外部の id でないか(受け口 externalIdOwners、設定 sameEmailPolicy)を見てから createWithIdentity
//     (行と同じ取引で身元の行と login の許可)。作れない提供元(Google・X)は not_registered(新規は 02-6 の登録の流れ)
// → bindVerifiedIdentity(login の許可が無ければ no_login_grant、D54 (5) D100)→ 同じ取引で最後の認証の時刻と情報の入れ物(届いた項目だけ、D60)
//   (新しく作った利用者なら用途 login の項目の granted も)→ establishSession
// - 表示名: 設定 loginMethodDisplayNames[名前] → 項目の defaultDisplayName → 作り手の既定「ユーザー」
// - 認証時刻: 項目が返さなければコードを交換した時刻(提供元がこのブラウザに今コードを出した = 利用者が今提供元を通った)
// 状態の分岐・署名・cookie は establishSession の物を使い、ここに写さない(D37)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import type { ConnectionIdentity, ConnectionProvider } from "@/lib/authBackend/points";
import { db } from "@/lib/drizzle";

import { authConfig } from "../../../config";
import { bindVerifiedIdentity, createWithIdentity } from "../identity";
import { LoginGrantMissingError } from "../identity/bindVerifiedIdentity";
import { findIdentityWithUser } from "../identity/findByIdentity";
import { canCreateFromIssuer } from "../identity/issuerReading";
import { establishSession } from "../session/establishSession";
import type { ConnectionPair } from "./catalog";
import { findExternalIdOwner } from "./externalIdOwner";
import { ConnectionFlowError, REACTIVATE_PATH } from "./flow/errors";
import { findIdentity, LOGIN_USE, touchAuthenticated, writeInfos } from "./store";

export type ConnectionLoginInput = {
  provider: ConnectionProvider;
  /** 提供元 × login の組(設定で出している物) */
  pair: ConnectionPair;
  verified: ConnectionIdentity;
  /** コードを交換した時刻(秒)。項目が認証時刻を返さない時に使う */
  exchangedAt: number;
  redirectAfter: string;
  responseCookies: ResponseCookies;
  ip?: string;
};

/** ログインしてセッションを出し、戻り先を返す。失敗は ConnectionFlowError か各誤り(呼び手がコードに替える) */
export async function completeConnectionLogin(input: ConnectionLoginInput): Promise<string> {
  const { provider, pair, verified } = input;
  const identityKey = { issuer: verified.issuer, subject: verified.subject };
  const existing = await findIdentityWithUser(identityKey);

  if (existing?.user.status === "withdrawn" && authConfig.loginMethodWithdrawn === "refuse") {
    throw new ConnectionFlowError("withdrawn", `退会済みの利用者の外部ログインを断った(${provider.name})`);
  }
  let isNewUser = false;
  if (!existing) {
    if (!canCreateFromIssuer(identityKey.issuer)) {
      throw new ConnectionFlowError("not_registered", `身元が無く、${provider.name} の身元からは利用者を作らない(02-6 の登録の流れ)`);
    }
    if (authConfig.sameEmailPolicy !== "separate" && (await findExternalIdOwner(identityKey))) {
      // 別の利用者が連携で持つ外部の id: 作らず、その利用者でのログインへ案内する(ask は今は guide と同じ)
      throw new ConnectionFlowError("linked_account", `外部の id を別の利用者が持っている(${provider.name})`);
    }
  }
  if (!existing || existing.user.status === "pending" || existing.user.status === "withdrawn") {
    // 新規は作る(同じ取引で身元の行・login の許可・節目 linked)/ pending は本登録 / withdrawn は上流の再登録の規則
    const displayName = authConfig.loginMethodDisplayNames[provider.name] ?? provider.defaultDisplayName ?? null;
    const created = await createWithIdentity({ identity: identityKey, displayName, ip: input.ip });
    isNewUser = created.isNewUser;
  }

  let bound;
  try {
    bound = await bindVerifiedIdentity({
      accountId: verified.subject,
      email: verified.email,
      phoneNumber: null,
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
  if (!bound) throw new ConnectionFlowError("failed", "作った利用者を身元で引けない");

  // 最後の認証の時刻と情報の入れ物(届いた項目だけ)。新しく作った利用者は用途 login の項目の granted も同じ取引で
  await db.transaction(async (tx) => {
    const identity = await findIdentity(identityKey, tx);
    if (!identity) throw new ConnectionFlowError("failed", "身元の行が無い");
    await touchAuthenticated(identity.id, LOGIN_USE, tx);
    await writeInfos(identity.id, verified.received, pair.info, tx);
    if (isNewUser) {
      await pair.useItem.granted({ userId: bound.user.id, provider: provider.name, issuer: identityKey.issuer, subject: identityKey.subject }, tx);
    }
  });

  const { requiresReactivation } = await establishSession({ cookies: input.responseCookies, identity: bound, ip: input.ip });
  return requiresReactivation ? REACTIVATE_PATH : input.redirectAfter;
}

