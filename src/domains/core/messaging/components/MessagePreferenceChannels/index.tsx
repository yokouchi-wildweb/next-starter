// src/domains/core/messaging/components/MessagePreferenceChannels/index.tsx
// セクションコンテナ(本人の通知の設定の 1 段目)。上に『すべての連絡を止める』(PreferenceStopAll)、その下にそのサービスに在る送信チャンネル
// (応答の channels のうち中身 kinds のある物)の行(PreferenceChannelLinkRow: 題・今の状態の 1 行)。行を押すとその送信チャンネルの設定(2 段目、
// MessagePreferenceChannel)へ。届かない・連携の要る送信チャンネルの案内は 2 段目に置き、ここは状態の 1 行だけ。送信チャンネルが 1 つでもこの段を出す
// 読み書きは hook useMessagePreferences だけ。取引の連絡(パスワードの再設定など)はここに出ず、止められない。文言は設定 messagingConfig.preferences.texts
// 下流が複製したら部品の import は入口へ向ける(CLAUDE.md core_ui)

"use client";

import { useCallback } from "react";

import { Stack } from "@/components/Layout/Stack";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { err } from "@/lib/errors";
import { useToast } from "@/lib/toast";

import {
  PreferenceChannelLinkRow,
  preferenceChannelStateText,
} from "@/domains/core/messaging/components/common/PreferenceChannelLinkRow";
import { PreferenceStopAll } from "@/domains/core/messaging/components/common/PreferenceStopAll";
import { messagingConfig } from "@/domains/core/messaging/config";
import { messagePreferenceChannelPath } from "@/domains/core/messaging/constants/preferences";
import { useMessagePreferences } from "@/domains/core/messaging/hooks/useMessagePreferences";

export type MessagePreferenceChannelsProps = {
  /** 送信チャンネルが 1 つも無いときの文言(既定 = 設定 preferences.texts.empty) */
  emptyText?: string;
};

export function MessagePreferenceChannels({ emptyText }: MessagePreferenceChannelsProps) {
  const { texts } = messagingConfig.preferences;
  const { showToast } = useToast();
  const { preferences, isLoading, error, retry, setAll, pendingKey } = useMessagePreferences();

  const guard = useCallback(
    (run: () => Promise<unknown>) => {
      run().catch((e: unknown) => showToast(err(e, texts.changeFailed), "error"));
    },
    [showToast, texts.changeFailed],
  );

  if (!preferences) {
    return (
      <LoadPendingNotice
        isLoading={isLoading}
        error={error}
        fallbackMessage={texts.fetchFailed}
        reloadLabel={texts.retryLabel}
        onReload={() => void retry()}
      />
    );
  }

  const shownChannels = preferences.channels.filter((channel) => channel.kinds.length > 0);
  return (
    <Stack gap="md">
      <PreferenceStopAll
        stopped={preferences.allOptedOut}
        disabled={pendingKey !== null}
        onChange={(stop) => guard(() => setAll(stop))}
      />
      {shownChannels.length === 0 ? (
        <Para tone="muted" align="center">
          {emptyText ?? texts.empty}
        </Para>
      ) : (
        <Stack gap="sm">
          {shownChannels.map((channel) => (
            <PreferenceChannelLinkRow
              key={channel.key}
              label={channel.label}
              state={preferenceChannelStateText(channel, preferences.allOptedOut)}
              href={messagePreferenceChannelPath(channel.key)}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
