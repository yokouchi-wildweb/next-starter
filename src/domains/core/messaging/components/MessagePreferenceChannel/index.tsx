// src/domains/core/messaging/components/MessagePreferenceChannel/index.tsx
// セクションコンテナ(本人の通知の設定の 2 段目 = 1 つの送信チャンネル)。応答の入れ子のまま 送信チャンネルの枠 > 種別の枠 > グループ > カテゴリーに並べる:
// - 送信チャンネルの枠(PreferenceChannelSection)= 送信チャンネルまるごとの切り替え。宛先の状態(address)で分ける: 連携の入口のある宛先の無い送信チャンネル・
//   届かない送信チャンネル(例 LINE の未連携・友だちでない)はスイッチと中身の代わりに案内
// - 種別の枠(PreferenceKindFrame)は見出しだけ(種別のスイッチは出さない。表示名は config の kindLabels の label、presenters の messageKindLabel)
// - グループの見出し(PreferenceGroupHeading、グループの無いカテゴリーは見出し無しで先)→ カテゴリーの行(PreferenceCategoryRow = この送信チャンネルの 1 マス)
// - カテゴリーまるごと(すべての送信チャンネル)の切り替え(PreferenceCategoryWideToggle)は showCategoryWide の時だけ各カテゴリーの行に(既定は出さない)
// - 広い停止が効いている間、その下の切り替えは本人の状態のまま押せない(D254): カテゴリーの行 = 応答の lockedBy / 送信チャンネルまるごと = 全部の停止 /
//   カテゴリーまるごと = 全部か種別まるごとの停止。止まった状態に寄せないので、広い停止を外すと本人の状態がそのまま生きる。全部の切り替えは 1 段目
// 送信チャンネルが応答に無い(中身が無い)時は設定 preferences.texts.empty(住所の確かめは 2 段目の loader)。読み書きは hook useMessagePreferences だけ。
// 下流が複製したら部品の import は入口へ向ける(CLAUDE.md core_ui)

"use client";

import { useCallback } from "react";

import { Stack } from "@/components/Layout/Stack";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { err } from "@/lib/errors";
import { useToast } from "@/lib/toast";

import { PreferenceCategoryRow } from "@/domains/core/messaging/components/common/PreferenceCategoryRow";
import { PreferenceCategoryWideToggle } from "@/domains/core/messaging/components/common/PreferenceCategoryWideToggle";
import {
  PreferenceChannelSection,
  preferenceChannelShowsSwitches,
} from "@/domains/core/messaging/components/common/PreferenceChannelSection";
import { PreferenceGroupHeading } from "@/domains/core/messaging/components/common/PreferenceGroupHeading";
import { PreferenceKindFrame } from "@/domains/core/messaging/components/common/PreferenceKindFrame";
import { messagingConfig } from "@/domains/core/messaging/config";
import { messageKindLabel } from "@/domains/core/messaging/presenters";
import { useMessagePreferences } from "@/domains/core/messaging/hooks/useMessagePreferences";

export type MessagePreferenceChannelProps = {
  /** 送信チャンネルの鍵(応答の channels[].key、2 段目の住所の [channel]) */
  channelKey: string;
  /** カテゴリーまるごと(すべての送信チャンネル)の切り替えを各カテゴリーの行に出す(既定 false) */
  showCategoryWide?: boolean;
  /** 送信チャンネルが応答に無いときの文言(既定 = 設定 preferences.texts.empty) */
  emptyText?: string;
};

export function MessagePreferenceChannel({ channelKey, showCategoryWide = false, emptyText }: MessagePreferenceChannelProps) {
  const { texts } = messagingConfig.preferences;
  const { showToast } = useToast();
  const { preferences, isLoading, error, retry, setCell, setCategoryWide, setChannelWide, pendingKey } = useMessagePreferences();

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

  const channel = preferences.channels.find((c) => c.key === channelKey && c.kinds.length > 0);
  if (!channel) {
    return (
      <Para tone="muted" align="center">
        {emptyText ?? texts.empty}
      </Para>
    );
  }
  // スイッチを出さない送信チャンネル(案内だけ)には中身を描かない
  if (!preferenceChannelShowsSwitches(channel)) {
    return <PreferenceChannelSection channel={channel} onChannelWideChange={() => undefined} />;
  }

  // 変えている最中は全部押せない。全部の停止の間は送信チャンネルまるごとも押せない(カテゴリーの行は応答の lockedBy で部品が押せなくする)
  const busy = pendingKey !== null;
  const locked = busy || preferences.allOptedOut;
  const categoryWide = new Map(preferences.categories.map((c) => [c.key, c.optedOut]));
  // カテゴリーまるごとの上の広い停止 = 全部か、そのカテゴリーの種別まるごと
  const kindStopped = new Set(preferences.kinds.filter((k) => k.optedOut).map((k) => k.kind));

  return (
    <PreferenceChannelSection
      channel={channel}
      disabled={locked}
      stoppedByAll={preferences.allOptedOut}
      onChannelWideChange={(stop) => guard(() => setChannelWide(channel.key, stop))}
    >
      {channel.kinds.map((frame) => (
        <PreferenceKindFrame key={frame.kind} label={messageKindLabel(frame.kind)}>
          {frame.groups.map((group) => (
            <Stack key={group.key ?? "-"} gap="xs">
              <PreferenceGroupHeading label={group.label} />
              {group.categories.map((category) => (
                <PreferenceCategoryRow
                  key={category.key}
                  category={category}
                  channelLabel={channel.label}
                  disabled={busy}
                  onChange={(receive) => guard(() => setCell(category.key, channel.key, receive))}
                >
                  {showCategoryWide && categoryWide.has(category.key) ? (
                    <PreferenceCategoryWideToggle
                      categoryLabel={category.label}
                      stopped={categoryWide.get(category.key) ?? false}
                      disabled={busy}
                      stoppedByAll={preferences.allOptedOut || kindStopped.has(frame.kind)}
                      onChange={(stop) => guard(() => setCategoryWide(category.key, stop))}
                    />
                  ) : null}
                </PreferenceCategoryRow>
              ))}
            </Stack>
          ))}
        </PreferenceKindFrame>
      ))}
    </PreferenceChannelSection>
  );
}
