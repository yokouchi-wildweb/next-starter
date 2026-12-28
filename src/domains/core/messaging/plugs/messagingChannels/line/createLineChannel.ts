// src/domains/core/messaging/plugs/messagingChannels/line/createLineChannel.ts
//
// LINE の送信チャンネルの項目を部品から作る(本物の部品は index.ts、テストは偽物を渡す)。
// - 入切: enabled(messaging の config channels.line.enabled、既定 切)。切の時は送る口が channel_off にする
// - 宛先: 通知の許可(用途 notify)が生きている LINE の身元の subject(auth の listNotifyRecipients)。友だちでないと分かっている
//   (提供元の状態 friend === false: ブロック・友だち追加をしていない)宛先は外す。分からない(null)宛先は送る(届かなければ配達の失敗が
//   連絡の停止に記録される、D55)
// - connectHref: LINE とつなぐ入口(好みの表が宛先の無い = 通知の許可の無い利用者に出す。門で閉じていれば表は出さない)
// - unreachable: 友だちでないと分かっている(friend === false)利用者と、友だち追加の URL(friendAddUrl、無ければ案内の文だけ)。
//   好みの表は LINE の欄を「届かない」で出す(D151 (2))。友だちの状態は auth の lineFriendStatus(webhook)で直る
// - 送信: lib/line の push(テキスト)に X-Line-Retry-Key を付ける(鍵 = lineRetryKey(冪等の鍵)。
//   冪等の鍵 = 配達の id、宛先が複数なら <id>:<番号> → 宛先ごとに送り直しの間で変わらない鍵。LINE が受付済みなら 409 = 成功)
// - 失敗の分類: lib/line の LineApiError の retryable → transient(429・5xx・応答なし。鍵があるので応答なしも送り直して二重にならない)/
//   それ以外 → permanent。LineApiError でない例外 → unknown

import { LineApiError, lineRetryKey } from "@/lib/line";
import { type ChannelAddress, type ChannelSendResult, type MessageChannel } from "@/lib/messaging";

/** LINE の宛先の候補(friend = 公式アカウントの友だちか。null = 分からない) */
export type LineRecipient = ChannelAddress & { friend: boolean | null };

export type LineChannelDeps = {
  enabled: boolean;
  findRecipients: (userIds: readonly string[]) => Promise<LineRecipient[]>;
  /** テキストを push する。options.retryKey = X-Line-Retry-Key に付ける鍵(UUID) */
  push: (to: string, text: string, options: { retryKey: string }) => Promise<unknown>;
  /** 宛先の無い利用者を案内する先(LINE の連携の入口) */
  connectHref?: string;
  /** 公式アカウントの友だち追加の URL(友だちでない・ブロックの利用者を案内する先。無ければ案内の文だけ) */
  friendAddUrl?: string;
};

/** lib/line の誤りから失敗の分類を決める */
export function classifyLineError(error: unknown): { kind: "transient" | "permanent" | "unknown"; reason: string } {
  if (!(error instanceof LineApiError)) return { kind: "unknown", reason: "send_threw" };
  const reason = error.status === null ? "line_no_response" : `http_${error.status}`;
  return { kind: error.retryable ? "transient" : "permanent", reason };
}

export function createLineChannel(deps: LineChannelDeps): MessageChannel {
  return {
    key: "line",
    label: "LINE",
    addressing: "user",
    enabled: deps.enabled,
    ...(deps.connectHref ? { connectHref: deps.connectHref } : {}),
    unreachable: {
      findUserIds: async (userIds) =>
        (await deps.findRecipients(userIds)).flatMap((recipient) => (recipient.friend === false && recipient.userId !== null ? [recipient.userId] : [])),
      ...(deps.friendAddUrl ? { href: deps.friendAddUrl } : {}),
    },
    resolveAddresses: async (userIds) =>
      (await deps.findRecipients(userIds)).filter((recipient) => recipient.friend !== false).map(({ userId, address }) => ({ userId, address })),
    // レイアウトの描き方(D124): LINE は要約の短い本文(無ければ本文)の文、行き先があれば次の行に URL
    summaryRenderable: true,
    renderFromSummary: (summary) => ({ text: [summary.shortBody ?? summary.body, summary.link?.url].filter(Boolean).join("\n") }),
    async send(targets) {
      const results: ChannelSendResult[] = [];
      for (const target of targets) {
        const text = String((target.content as { text?: unknown }).text ?? "");
        try {
          await deps.push(target.address, text, { retryKey: lineRetryKey(target.idempotencyKey) });
          results.push({ address: target.address, kind: "sent", provider: "line", providerMessageId: null });
        } catch (error) {
          const { kind, reason } = classifyLineError(error);
          results.push({
            address: target.address,
            kind,
            reason,
            message: error instanceof Error ? error.message : String(error),
            provider: "line",
          });
        }
      }
      return results;
    },
  };
}
