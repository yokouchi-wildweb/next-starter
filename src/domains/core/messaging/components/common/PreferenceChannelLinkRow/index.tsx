// src/domains/core/messaging/components/common/PreferenceChannelLinkRow/index.tsx
// 部品(props だけ): 通知設定の 1 段目の送信チャンネルの行(題・今の状態の 1 行・右の山形)。押すとその送信チャンネルの設定(2 段目)へ。
// 見た目はマイページのアカウントの行にそろえる。状態の文は preferenceChannelStateText(応答の送信チャンネルと allOptedOut から、設定 preferences.texts の channelState*)

import { ChevronRightIcon } from "lucide-react";

import { Block } from "@/components/Layout/Block";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";

import { messagingConfig } from "@/domains/core/messaging/config";
import type { MessagePreferenceChannelDto } from "@/domains/core/messaging/services/client/preferenceClient";

/** 1 段目の行に出す今の状態の文: 連携が必要 / 届かない / すべて止めている / 受け取らない / 受け取る */
export function preferenceChannelStateText(
  channel: Pick<MessagePreferenceChannelDto, "address" | "connectHref" | "connectTexts" | "optedOut">,
  allOptedOut: boolean,
): string {
  const { texts } = messagingConfig.preferences;
  if (channel.address === "missing" && channel.connectHref) return channel.connectTexts?.state ?? texts.channelStateConnectRequired;
  if (channel.address === "unreachable") return texts.channelStateUnreachable;
  if (allOptedOut) return texts.channelStateStoppedByAll;
  return channel.optedOut ? texts.channelStateStopped : texts.channelStateReceiving;
}

export type PreferenceChannelLinkRowProps = {
  /** 送信チャンネルの表示名 */
  label: string;
  /** 今の状態の 1 行(既定の画面は preferenceChannelStateText) */
  state: string;
  /** その送信チャンネルの設定(2 段目)の住所 */
  href: string;
};

export function PreferenceChannelLinkRow({ label, state, href }: PreferenceChannelLinkRowProps) {
  return (
    <Link
      href={href}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-card px-5 py-4 text-left shadow-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Block>
        <Para size="sm" weight="medium" tone="default" align="inherit" className="my-0">
          {label}
        </Para>
        <Para size="xs" tone="muted" weight="inherit" align="inherit" className="my-0">
          {state}
        </Para>
      </Block>
      <ChevronRightIcon className="h-5 w-5 text-muted-foreground" aria-hidden />
    </Link>
  );
}
