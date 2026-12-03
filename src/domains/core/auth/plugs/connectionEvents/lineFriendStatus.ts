// src/domains/core/auth/plugs/connectionEvents/lineFriendStatus.ts
// 増設点 connectionEvents の上流の項目: LINE の友だちの状態(公式アカウントの友だち追加 follow・ブロック unfollow)を、
// その身元の通知の許可(用途 notify)の提供元の状態 provider_state に書く(D55: 提供元 × 用途ごとの状態は許可の行に持つ)。
// - provider_state = { friend: true | false, changedAt: 出来事の時刻(ISO) }。古い出来事で新しい状態を上書きしない
// - 身元が無い・通知の許可が無い = 何もしない(許可を作らない。通知の許可はつなぐ流れだけが作る)

import type { ConnectionEventHandler } from "@/domains/core/auth/types";

import { findGrant, setGrantProviderState } from "../../services/server/connections/store";

/** 通知の用途の名前(messaging の用途の項目 notify) */
const NOTIFY_USE = "notify";

export const item: ConnectionEventHandler = {
  provider: "line",
  kinds: ["follow", "unfollow"],
  async handle(ctx, tx) {
    if (!ctx.identity) return;
    const grant = await findGrant(ctx.identity.id, NOTIFY_USE, tx);
    if (!grant) return;
    const changedAt = ctx.event.occurredAt.toISOString();
    const previous = grant.provider_state?.changedAt;
    if (typeof previous === "string" && previous > changedAt) return;
    await setGrantProviderState(
      ctx.identity.id,
      NOTIFY_USE,
      { ...(grant.provider_state ?? {}), friend: ctx.event.kind === "follow", changedAt },
      tx,
    );
  },
};
