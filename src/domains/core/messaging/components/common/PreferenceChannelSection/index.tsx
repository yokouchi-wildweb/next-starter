// src/domains/core/messaging/components/common/PreferenceChannelSection/index.tsx
// 部品(props だけ): 1 つの送信チャンネルの枠(第 1 階層)。題と、宛先の状態(channel.address、D151 (2))で分けた中身:
// - ready = 送信チャンネルまるごとの切り替え(入 = この送信チャンネルで受け取る)+ 中身(種別の枠、children)
// - missing で連携の入口(connectHref)がある = スイッチと中身を出さず、connectRequired の文 +［connectLabel］(例 LINE の通知の許可が無い)。送信チャンネルが自分の文(connectTexts)を持てばそちら
// - missing で入口が無い = 今までどおり切り替え + 中身に addressMissing の注記
// - unreachable = スイッチと中身を出さず、unreachable の文 + 案内先(reachHref)があれば［reachLabel］(例 LINE の友だちでない・ブロック → 友だち追加)
// 全部の停止の間(stoppedByAll)は送信チャンネルまるごとの切り替えを本人の状態(channel.optedOut)のまま押せなくし、理由を出す(全部を戻すとそのまま生きる)
// 文言は設定 messagingConfig.preferences.texts({channel} = 送信チャンネルの表示名)

"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/Button/Button";
import { SwitchInput } from "@/components/Input/SwitchInput";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { SecTitle } from "@/components/TextBlocks/SecTitle";
import { Span } from "@/components/TextBlocks/Span";

import { preferenceViaReason } from "@/domains/core/messaging/components/common/PreferenceCategoryRow";
import { messagingConfig } from "@/domains/core/messaging/config";
import type { MessagePreferenceChannelDto } from "@/domains/core/messaging/services/client/preferenceClient";

export type PreferenceChannelSectionProps = {
  channel: Pick<MessagePreferenceChannelDto, "key" | "label" | "address" | "connectHref" | "connectTexts" | "reachHref" | "optedOut">;
  /** 送信チャンネルまるごとの切り替えを押せなくする(変えている最中・全部を止めている間) */
  disabled?: boolean;
  /** すべての連絡を止めている(応答の allOptedOut)。切で見せて押せなくする */
  stoppedByAll?: boolean;
  /** stop = true で送信チャンネルまるごとを止める */
  onChannelWideChange: (stop: boolean) => void;
  children?: ReactNode;
};

/** スイッチ(と中身)を出す送信チャンネルか: 届く宛先がある、または宛先が無いが連携の入口も無い(今までどおり) */
export function preferenceChannelShowsSwitches(channel: Pick<MessagePreferenceChannelDto, "address" | "connectHref">): boolean {
  return channel.address === "ready" || (channel.address === "missing" && !channel.connectHref);
}

export function PreferenceChannelSection({ channel, disabled = false, stoppedByAll = false, onChannelWideChange, children }: PreferenceChannelSectionProps) {
  const { texts } = messagingConfig.preferences;
  const withChannel = (text: string) => text.replace("{channel}", channel.label);

  if (channel.address === "missing" && channel.connectHref) {
    return (
      <Block className="rounded-md border border-border p-4" data-slot="preference-channel-connect">
        <Stack gap="sm">
          <SecTitle>{channel.label}</SecTitle>
          <Para size="sm" tone="muted" className="my-0">
            {withChannel(channel.connectTexts?.required ?? texts.connectRequired)}
          </Para>
          <Flex>
            <Button size="sm" asChild>
              {/* eslint-disable-next-line raw-elements/no-raw-element -- 連携の開始の route は副作用のある GET(流れの cookie を書き提供元へ移す)。文書の遷移として 1 回だけ走らせる(next/link は先読みする) */}
              <a href={channel.connectHref}>{withChannel(channel.connectTexts?.button ?? texts.connectLabel)}</a>
            </Button>
          </Flex>
        </Stack>
      </Block>
    );
  }

  if (channel.address === "unreachable") {
    return (
      <Block className="rounded-md border border-border p-4" data-slot="preference-channel-unreachable">
        <Stack gap="sm">
          <SecTitle>{channel.label}</SecTitle>
          <Para size="sm" tone="muted" className="my-0">
            {withChannel(texts.unreachable)}
          </Para>
          {channel.reachHref ? (
            <Flex>
              <Button size="sm" variant="outline" asChild>
                <Link href={channel.reachHref} target="_blank" rel="noopener noreferrer">
                  {withChannel(texts.reachLabel)}
                </Link>
              </Button>
            </Flex>
          ) : null}
        </Stack>
      </Block>
    );
  }

  return (
    <Block className="rounded-md border border-border p-4">
      <Stack gap="md">
        <Flex justify="between" align="center" gap="lg">
          <Stack gap="none">
            <SecTitle>{channel.label}</SecTitle>
            {channel.address === "missing" ? (
              <Span size="xs" tone="muted">
                {withChannel(texts.addressMissing)}
              </Span>
            ) : null}
            {stoppedByAll ? (
              <Span size="xs" tone="muted">
                {preferenceViaReason("all")}
              </Span>
            ) : null}
          </Stack>
          <SwitchInput
            value={!channel.optedOut}
            onChange={(receive) => onChannelWideChange(!receive)}
            disabled={disabled || stoppedByAll}
            aria-label={withChannel(texts.channelReceive)}
          />
        </Flex>
        {children}
      </Stack>
    </Block>
  );
}
