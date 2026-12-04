// src/domains/core/auth/services/server/connections/addUse.ts
//
// ログイン中の利用者に、提供元 × 用途の許可を 1 つ足す(流れの mode add、auth.connectionFlows、D49 D54 (5) D112)。戻り(./flow/complete.ts)が呼ぶ。
// 足す用途ごとに提供元の認証を 1 回通る(その認証がつなぐ操作そのもの。本人確認のやり直しの仕組みは無い、D112)。
// 1 つの取引(送り箱の withOutbox、閉じていればふつうの取引: ../outboxScope.ts)で:
//   - 戻った身元 (issuer, subject) は、始めた利用者の身元か、まだ誰の物でもない身元だけ(別の利用者の物 = held_by_other)
//   - 1 人の上限(用途の perPersonLimit): この身元がまだその用途を持たず、利用者がその用途の許可を上限まで持っていれば limit_reached
//   - 身元の行(無ければ作る)・用途の許可(範囲 = 提供元が許した範囲、最後の認証の時刻)・鍵(用途の keyStorage の枠だけ、暗号にして)・
//     情報の入れ物(届いた項目だけ、D60)・身元の最終使用
//   - 新しい許可なら用途の項目の granted(外への副作用は enqueueOutbox だけ)と監査 auth.connection.granted
// 取引の後: 用途 login を新しく足したら、利用者のほかの届け先へ知らせる(auth.loginAdded、メールのある利用者だけ、送りっぱなし)

import { auditLogger } from "@/domains/core/auditLog/services/server";
import { messagingService } from "@/domains/core/messaging/services/server";
import { userService } from "@/domains/core/user/services/server/userService";
import type { ConnectionIdentity, ConnectionProvider } from "@/lib/authBackend/points";

import { message as loginAddedMessage } from "../../../plugs/messages/loginAdded";
import { runWithOutbox } from "../outboxScope";
import { securityNoticeContact } from "../securityNoticeContact";
import type { ConnectionPair } from "./catalog";
import { assertSwitchDone } from "../identity/switchGate";
import { ConnectionFlowError } from "./flow/errors";
import {
  countUseGrantsOfUser,
  findGrant,
  findIdentity,
  IdentityHeldByOtherUserError,
  linkIdentity,
  LOGIN_USE,
  setGrantProviderState,
  touchAuthenticated,
  upsertGrant,
  writeInfos,
  writeKeys,
} from "./store";

export type AddConnectionUseInput = {
  /** 始めた(今もセッションの)利用者 */
  userId: string;
  provider: ConnectionProvider;
  pair: ConnectionPair;
  verified: ConnectionIdentity;
};

export type AddConnectionUseResult = {
  /** この呼び出しで許可を新しく作った時 true(在った許可は範囲と時刻を上書き) */
  created: boolean;
};

/** 用途の許可を足す。失敗は ConnectionFlowError(held_by_other・limit_reached)か各誤り */
export async function addConnectionUse(input: AddConnectionUseInput): Promise<AddConnectionUseResult> {
  // 切り替えを待つ間は身元・許可を書かない(D103: 503 auth_switch_pending)
  await assertSwitchDone();
  const { userId, provider, pair, verified } = input;
  const key = { issuer: verified.issuer, subject: verified.subject };
  const useItem = pair.useItem;

  const result = await runWithOutbox(async ({ tx }) => {
    const existing = await findIdentity(key, tx);
    if (existing && existing.user_id !== userId) {
      throw new ConnectionFlowError("held_by_other", `${provider.name} の外部アカウントは別の利用者につながっている`);
    }
    const alreadyGranted = existing ? (await findGrant(existing.id, pair.use, tx)) !== null : false;
    if (!alreadyGranted && useItem.perPersonLimit !== undefined) {
      const held = await countUseGrantsOfUser(userId, pair.use, tx);
      if (held >= useItem.perPersonLimit) {
        throw new ConnectionFlowError("limit_reached", `用途 ${pair.use} の 1 人の上限 ${useItem.perPersonLimit} に達している`);
      }
    }

    let identity;
    try {
      identity = await linkIdentity({ ...key, userId }, tx);
    } catch (error) {
      if (error instanceof IdentityHeldByOtherUserError) {
        throw new ConnectionFlowError("held_by_other", `${provider.name} の外部アカウントは別の利用者につながっている`);
      }
      throw error;
    }
    const { created } = await upsertGrant({ identityId: identity.id, use: pair.use, scope: verified.grantedScopes }, tx);
    if (useItem.keyStorage !== "none") await writeKeys(identity.id, verified.keys, useItem.keyStorage, tx);
    await writeInfos(identity.id, verified.received, pair.info, tx);
    await touchAuthenticated(identity.id, pair.use, tx);

    if (created) {
      await useItem.granted(
        {
          userId,
          provider: provider.name,
          issuer: key.issuer,
          subject: key.subject,
          received: verified.received,
          setProviderState: async (state) => {
            await setGrantProviderState(identity.id, pair.use, state, tx);
          },
        },
        tx,
      );
      await auditLogger.record({
        targetType: "user",
        targetId: userId,
        subjectUserId: userId,
        action: "auth.connection.granted",
        metadata: { provider: provider.name, use: pair.use },
        tx,
      });
    }
    return { created };
  });

  if (result.created && pair.use === LOGIN_USE) notifyLoginAdded(userId, provider.label);
  return result;
}

/** ログインの方法を足した知らせ(メールのある利用者だけ。送りっぱなし、失敗は記録だけ) */
function notifyLoginAdded(userId: string, providerLabel: string): void {
  void (async () => {
    const user = await userService.findIdentityUser(userId);
    if (!user?.email) return;
    await messagingService.sendMessage(loginAddedMessage, {
      recipient: { userId },
      vars: { provider: providerLabel, occurredAt: new Date().toLocaleString("ja-JP"), contactEmail: securityNoticeContact() },
    });
  })().catch((error) => console.warn("[connections] failed to send the login-added notice", error));
}
